package handlers

import (
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"time"

	"lendcore-backend/internal/middleware"
	"lendcore-backend/internal/models"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
)

const tokenTTL = 24 * time.Hour

// AuthHandler handles authentication endpoints.
type AuthHandler struct {
	DB        *sql.DB
	JWTSecret string
}

// NewAuthHandler constructs a new AuthHandler.
func NewAuthHandler(db *sql.DB, jwtSecret string) *AuthHandler {
	return &AuthHandler{
		DB:        db,
		JWTSecret: jwtSecret,
	}
}

// Login handles POST /api/auth/login.
func (h *AuthHandler) Login(c *gin.Context) {
	var req models.LoginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Username and password are required",
		})
		return
	}

	username := strings.TrimSpace(req.Username)
	if username == "" || req.Password == "" {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Username and password are required",
		})
		return
	}
	if len(username) > 100 || len(req.Password) > 200 {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Username or password exceeds maximum allowed length",
		})
		return
	}

	const query = `
		SELECT
			u.id,
			u.username,
			u.password_hash,
			u.full_name,
			u.email,
			u.role,
			u.entity_id,
			e.name AS entity_name,
			u.division_id,
			d.name AS division_name,
			u.is_active,
			u.created_at,
			u.updated_at
		FROM users u
		LEFT JOIN entities e ON e.id = u.entity_id
		LEFT JOIN divisions d ON d.id = u.division_id
		WHERE u.username = $1
		LIMIT 1
	`

	var user models.User
	err := h.DB.QueryRowContext(c.Request.Context(), query, username).Scan(
		&user.ID,
		&user.Username,
		&user.PasswordHash,
		&user.FullName,
		&user.Email,
		&user.Role,
		&user.EntityID,
		&user.Entity,
		&user.DivisionID,
		&user.Division,
		&user.IsActive,
		&user.CreatedAt,
		&user.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusUnauthorized, gin.H{
				"error": "Invalid username or password",
			})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Failed to query user account",
		})
		return
	}

	if !user.IsActive {
		c.JSON(http.StatusForbidden, gin.H{
			"error": "Account is inactive",
		})
		return
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.Password)); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "Invalid username or password",
		})
		return
	}

	token, err := middleware.GenerateToken(user, h.JWTSecret, tokenTTL)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Failed to generate authentication token",
		})
		return
	}

	c.JSON(http.StatusOK, models.LoginResponse{
		Token: token,
		User:  user,
	})
}

// Me handles GET /api/auth/me.
func (h *AuthHandler) Me(c *gin.Context) {
	userIDVal, exists := c.Get(middleware.ContextUserID)
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "Unauthorized",
		})
		return
	}

	userID, ok := userIDVal.(int64)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "Invalid user context",
		})
		return
	}

	const query = `
		SELECT
			u.id,
			u.username,
			u.full_name,
			u.email,
			u.role,
			u.entity_id,
			e.name AS entity_name,
			u.division_id,
			d.name AS division_name,
			u.is_active,
			u.created_at,
			u.updated_at
		FROM users u
		LEFT JOIN entities e ON e.id = u.entity_id
		LEFT JOIN divisions d ON d.id = u.division_id
		WHERE u.id = $1
		LIMIT 1
	`

	var user models.User
	err := h.DB.QueryRowContext(c.Request.Context(), query, userID).Scan(
		&user.ID,
		&user.Username,
		&user.FullName,
		&user.Email,
		&user.Role,
		&user.EntityID,
		&user.Entity,
		&user.DivisionID,
		&user.Division,
		&user.IsActive,
		&user.CreatedAt,
		&user.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusUnauthorized, gin.H{
				"error": "User not found",
			})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Failed to fetch user profile",
		})
		return
	}

	if !user.IsActive {
		c.JSON(http.StatusForbidden, gin.H{
			"error": "Account is inactive",
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"user": user,
	})
}
