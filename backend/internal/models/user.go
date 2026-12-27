package models

import "time"

const (
	RoleRequestor = "requestor"
	RoleSuperior  = "superior"
	RoleCustody   = "custody"
)

// Entity maps to the `entities` table.
type Entity struct {
	ID        int       `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"created_at"`
}

// Division maps to the `divisions` table.
type Division struct {
	ID        int       `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"created_at"`
}

// User maps to the `users` table joined with optional entity & division names.
type User struct {
	ID           int64     `json:"id"`
	Username     string    `json:"username"`
	PasswordHash string    `json:"-"`
	FullName     string    `json:"full_name"`
	Email        string    `json:"email"`
	Role         string    `json:"role"`
	EntityID     *int      `json:"entity_id"`
	Entity       *string   `json:"entity"`
	DivisionID   *int      `json:"division_id"`
	Division     *string   `json:"division"`
	IsActive     bool      `json:"is_active"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

// SuperiorOption represents an active user with role `superior` for dropdown selection.
type SuperiorOption struct {
	ID         int64   `json:"id"`
	Username   string  `json:"username"`
	FullName   string  `json:"full_name"`
	Email      string  `json:"email"`
	Role       string  `json:"role"`
	EntityID   *int    `json:"entity_id"`
	Entity     *string `json:"entity"`
	DivisionID *int    `json:"division_id"`
	Division   *string `json:"division"`
}

// LoginRequest is the payload for POST /api/auth/login.
type LoginRequest struct {
	Username string `json:"username" binding:"required"`
	Password string `json:"password" binding:"required"`
}

// LoginResponse is returned by POST /api/auth/login on success.
type LoginResponse struct {
	Token string `json:"token"`
	User  User   `json:"user"`
}
