package utils

import (
	"errors"
	"fmt"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const (
	SuperiorApprovalPurpose = "superior_approval"
	SuperiorApprovalTTL     = 14 * 24 * time.Hour
)

// SuperiorApprovalClaims defines the JWT claims for passwordless superior magic-link reviews.
type SuperiorApprovalClaims struct {
	Purpose       string `json:"purpose"`
	RequestID     int64  `json:"request_id"`
	SuperiorID    int64  `json:"superior_id"`
	SuperiorEmail string `json:"superior_email"`
	jwt.RegisteredClaims
}

// GenerateSuperiorApprovalToken creates a signed 14-day HS256 JWT for superior email review.
func GenerateSuperiorApprovalToken(requestID, superiorID int64, superiorEmail, jwtSecret string) (string, error) {
	now := time.Now()
	claims := SuperiorApprovalClaims{
		Purpose:       SuperiorApprovalPurpose,
		RequestID:     requestID,
		SuperiorID:    superiorID,
		SuperiorEmail: superiorEmail,
		RegisteredClaims: jwt.RegisteredClaims{
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(SuperiorApprovalTTL)),
			Issuer:    "lendcore-api",
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(jwtSecret))
}

// ParseSuperiorApprovalToken validates a superior magic-link JWT and returns its claims.
func ParseSuperiorApprovalToken(tokenStr, jwtSecret string) (*SuperiorApprovalClaims, error) {
	if tokenStr == "" {
		return nil, errors.New("approval token is required")
	}

	claims := &SuperiorApprovalClaims{}
	token, err := jwt.ParseWithClaims(tokenStr, claims, func(token *jwt.Token) (any, error) {
		if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", token.Header["alg"])
		}
		return []byte(jwtSecret), nil
	})
	if err != nil || !token.Valid {
		return nil, errors.New("invalid or expired approval token")
	}

	if claims.Purpose != SuperiorApprovalPurpose {
		return nil, errors.New("invalid approval token purpose")
	}
	if claims.RequestID <= 0 || claims.SuperiorID <= 0 {
		return nil, errors.New("invalid approval token claims")
	}

	return claims, nil
}
