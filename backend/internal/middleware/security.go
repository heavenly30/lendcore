package middleware

import (
	"fmt"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

// SecurityHeadersMiddleware attaches standard HTTP security headers to every API response.
func SecurityHeadersMiddleware(isProduction bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		h := c.Writer.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()")
		h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		if isProduction {
			h.Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
		}
		c.Next()
	}
}

// MaxBodySizeMiddleware bounds incoming request body size to prevent memory exhaustion.
func MaxBodySizeMiddleware(maxBytes int64) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Body != nil {
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxBytes)
		}
		c.Next()
	}
}

// SafeRecoveryMiddleware recovers from panics without leaking stack traces in production.
func SafeRecoveryMiddleware(isProduction bool) gin.HandlerFunc {
	return gin.CustomRecovery(func(c *gin.Context, recovered any) {
		if isProduction {
			log.Printf("[PANIC RECOVERED] method=%s path=%s", c.Request.Method, c.Request.URL.Path)
		} else {
			log.Printf("[PANIC RECOVERED] method=%s path=%s err=%v", c.Request.Method, c.Request.URL.Path, recovered)
		}
		c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{
			"error": "Internal server error",
		})
	})
}

// RedactSafeLogger logs HTTP requests while masking sensitive query tokens (e.g. ?token=).
func RedactSafeLogger() gin.HandlerFunc {
	return gin.LoggerWithFormatter(func(param gin.LogFormatterParams) string {
		path := param.Path
		if idx := strings.Index(path, "token="); idx != -1 {
			path = redactTokenQuery(path)
		}
		return fmt.Sprintf("[GIN] %s | %3d | %13v | %15s | %-7s %s\n",
			param.TimeStamp.Format("2006/01/02 - 15:04:05"),
			param.StatusCode,
			param.Latency,
			param.ClientIP,
			param.Method,
			path,
		)
	})
}

func redactTokenQuery(rawPath string) string {
	parts := strings.SplitN(rawPath, "?", 2)
	if len(parts) != 2 {
		return rawPath
	}
	pairs := strings.Split(parts[1], "&")
	for i, p := range pairs {
		if strings.HasPrefix(p, "token=") {
			pairs[i] = "token=[REDACTED]"
		}
	}
	return parts[0] + "?" + strings.Join(pairs, "&")
}

// RateLimiter implements a thread-safe per-IP sliding-window rate limiter.
type RateLimiter struct {
	mu          sync.Mutex
	buckets     map[string][]time.Time
	maxRequests int
	window      time.Duration
	lastCleanup time.Time
}

// NewRateLimiter constructs a RateLimiter allowing maxRequests per window per IP.
func NewRateLimiter(maxRequests int, window time.Duration) *RateLimiter {
	return &RateLimiter{
		buckets:     make(map[string][]time.Time),
		maxRequests: maxRequests,
		window:      window,
		lastCleanup: time.Now(),
	}
}

// Middleware enforces the rate limit and returns 429 Too Many Requests when exceeded.
func (rl *RateLimiter) Middleware(message string) gin.HandlerFunc {
	if message == "" {
		message = "Too many requests. Please try again later."
	}
	return func(c *gin.Context) {
		ip := c.ClientIP()
		if !rl.allow(ip) {
			c.AbortWithStatusJSON(http.StatusTooManyRequests, gin.H{
				"error": message,
			})
			return
		}
		c.Next()
	}
}

func (rl *RateLimiter) allow(key string) bool {
	now := time.Now()
	cutoff := now.Add(-rl.window)

	rl.mu.Lock()
	defer rl.mu.Unlock()

	if now.Sub(rl.lastCleanup) > rl.window*2 {
		for k, times := range rl.buckets {
			valid := filterAfter(times, cutoff)
			if len(valid) == 0 {
				delete(rl.buckets, k)
			} else {
				rl.buckets[k] = valid
			}
		}
		rl.lastCleanup = now
	}

	recent := filterAfter(rl.buckets[key], cutoff)
	if len(recent) >= rl.maxRequests {
		rl.buckets[key] = recent
		return false
	}

	rl.buckets[key] = append(recent, now)
	return true
}

func filterAfter(times []time.Time, cutoff time.Time) []time.Time {
	out := times[:0]
	for _, t := range times {
		if t.After(cutoff) {
			out = append(out, t)
		}
	}
	return out
}
