package config

import (
	"database/sql"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	"github.com/joho/godotenv"
	_ "github.com/lib/pq"
)

// Config holds application configuration loaded from environment variables.
type Config struct {
	AppEnv         string
	Port           string
	DBHost         string
	DBPort         string
	DBUser         string
	DBPassword     string
	DBName         string
	DBSSLMode      string
	JWTSecret      string
	FrontendOrigin string
	AllowedOrigins []string
	AppFrontendURL string
	SMTPHost       string
	SMTPPort       string
	SMTPUsername   string
	SMTPPassword   string
	SMTPFromName   string
	SMTPFromEmail  string
}

// IsProduction returns true when APP_ENV is set to "production".
func (c *Config) IsProduction() bool {
	return c != nil && strings.EqualFold(strings.TrimSpace(c.AppEnv), "production")
}

// LoadConfig loads environment variables from .env (if present) and returns Config.
func LoadConfig() (*Config, error) {
	if err := godotenv.Load(); err != nil {
		log.Println("warning: .env file not found, falling back to system environment variables")
	}

	appEnv := strings.ToLower(strings.TrimSpace(getEnv("APP_ENV", "development")))
	if appEnv != "production" {
		appEnv = "development"
	}

	frontendOrigin := strings.TrimRight(getEnv("FRONTEND_ORIGIN", "http://localhost:3000"), "/")
	appFrontendURL := strings.TrimRight(getEnv("APP_FRONTEND_URL", frontendOrigin), "/")
	allowedOrigins := parseAllowedOrigins(os.Getenv("ALLOWED_ORIGINS"), frontendOrigin)

	smtpUsername := strings.TrimSpace(os.Getenv("SMTP_USERNAME"))
	smtpFromEmail := strings.TrimSpace(os.Getenv("SMTP_FROM_EMAIL"))
	if smtpFromEmail == "" {
		smtpFromEmail = smtpUsername
	}

	cfg := &Config{
		AppEnv:         appEnv,
		Port:           getEnv("PORT", "8080"),
		DBHost:         getEnv("DB_HOST", "localhost"),
		DBPort:         getEnv("DB_PORT", "5432"),
		DBUser:         getEnv("DB_USER", "postgres"),
		DBPassword:     os.Getenv("DB_PASSWORD"),
		DBName:         getEnv("DB_NAME", "lendcore"),
		DBSSLMode:      getEnv("DB_SSLMODE", "disable"),
		JWTSecret:      os.Getenv("JWT_SECRET"),
		FrontendOrigin: frontendOrigin,
		AllowedOrigins: allowedOrigins,
		AppFrontendURL: appFrontendURL,
		SMTPHost:       strings.TrimSpace(os.Getenv("SMTP_HOST")),
		SMTPPort:       getEnv("SMTP_PORT", "587"),
		SMTPUsername:   smtpUsername,
		SMTPPassword:   os.Getenv("SMTP_PASSWORD"),
		SMTPFromName:   getEnv("SMTP_FROM_NAME", "LendCore"),
		SMTPFromEmail:  smtpFromEmail,
	}

	if cfg.DBPassword == "" {
		return nil, fmt.Errorf("DB_PASSWORD is required")
	}
	if cfg.JWTSecret == "" {
		return nil, fmt.Errorf("JWT_SECRET is required")
	}
	if cfg.IsProduction() && len(cfg.JWTSecret) < 32 {
		log.Println("warning: JWT_SECRET is shorter than 32 characters; please rotate to a strong secret in production")
	}

	return cfg, nil
}

// ConnectDB opens and verifies a PostgreSQL connection pool using lib/pq.
// No schema migration is performed; tables are managed manually via DBeaver.
func ConnectDB(cfg *Config) (*sql.DB, error) {
	dsn := fmt.Sprintf(
		"host=%s port=%s user=%s password=%s dbname=%s sslmode=%s",
		cfg.DBHost,
		cfg.DBPort,
		cfg.DBUser,
		cfg.DBPassword,
		cfg.DBName,
		cfg.DBSSLMode,
	)

	db, err := sql.Open("postgres", dsn)
	if err != nil {
		return nil, fmt.Errorf("failed to open database connection: %w", err)
	}

	db.SetMaxOpenConns(25)
	db.SetMaxIdleConns(10)
	db.SetConnMaxLifetime(5 * time.Minute)

	if err := db.Ping(); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("failed to ping database %q on %s:%s: %w", cfg.DBName, cfg.DBHost, cfg.DBPort, err)
	}

	log.Printf("connected to PostgreSQL database %q on %s:%s (env=%s)", cfg.DBName, cfg.DBHost, cfg.DBPort, cfg.AppEnv)
	return db, nil
}

func parseAllowedOrigins(raw, fallback string) []string {
	origins := make([]string, 0)
	seen := make(map[string]bool)

	addOrigin := func(val string) {
		trimmed := strings.TrimRight(strings.TrimSpace(val), "/")
		// Never allow wildcard "*" alongside AllowCredentials=true
		if trimmed == "" || trimmed == "*" || seen[trimmed] {
			return
		}
		seen[trimmed] = true
		origins = append(origins, trimmed)
	}

	for _, part := range strings.Split(raw, ",") {
		addOrigin(part)
	}

	if len(origins) == 0 {
		addOrigin(fallback)
	}
	if len(origins) == 0 {
		addOrigin("http://localhost:3000")
	}

	return origins
}

func getEnv(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
