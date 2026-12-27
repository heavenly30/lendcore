package routes

import (
	"context"
	"database/sql"
	"net/http"
	"time"

	"lendcore-backend/internal/config"
	"lendcore-backend/internal/handlers"
	"lendcore-backend/internal/middleware"
	"lendcore-backend/internal/models"
	"lendcore-backend/internal/services"

	"github.com/gin-gonic/gin"
)

const maxRequestBodyBytes = 1 << 20 // 1 MB JSON body limit

// SetupRouter initializes the Gin engine, middleware, and all API routes.
func SetupRouter(db *sql.DB, cfg *config.Config, emailSvc *services.EmailService) *gin.Engine {
	if cfg.IsProduction() {
		gin.SetMode(gin.ReleaseMode)
	} else {
		gin.SetMode(gin.DebugMode)
	}

	router := gin.New()
	router.Use(
		middleware.RedactSafeLogger(),
		middleware.SafeRecoveryMiddleware(cfg.IsProduction()),
		middleware.SecurityHeadersMiddleware(cfg.IsProduction()),
		middleware.MaxBodySizeMiddleware(maxRequestBodyBytes),
		middleware.CORSMiddleware(cfg.AllowedOrigins),
	)

	if emailSvc == nil {
		emailSvc = services.NewEmailService(cfg)
	}

	authHandler := handlers.NewAuthHandler(db, cfg.JWTSecret)
	masterHandler := handlers.NewMasterHandler(db)
	lendingHandler := handlers.NewLendingHandler(db, cfg, emailSvc)
	reportHandler := handlers.NewReportHandler(db)
	notificationHandler := handlers.NewNotificationHandler(db)

	loginLimiter := middleware.NewRateLimiter(10, 1*time.Minute)
	magicReviewLimiter := middleware.NewRateLimiter(10, 1*time.Minute)

	api := router.Group("/api")
	{
		// Public endpoints
		api.GET("/health", func(c *gin.Context) {
			ctx, cancel := context.WithTimeout(c.Request.Context(), 3*time.Second)
			defer cancel()

			if err := db.PingContext(ctx); err != nil {
				c.JSON(http.StatusServiceUnavailable, gin.H{
					"status":   "error",
					"database": "disconnected",
				})
				return
			}

			c.JSON(http.StatusOK, gin.H{
				"status":   "ok",
				"database": "connected",
			})
		})

		api.POST("/auth/login", loginLimiter.Middleware("Too many login attempts. Please wait a minute and try again."), authHandler.Login)
		api.GET("/superior-review/:id", lendingHandler.GetSuperiorReview)
		api.POST("/superior-review/:id/action", magicReviewLimiter.Middleware("Too many approval requests. Please wait a minute and try again."), lendingHandler.SubmitSuperiorReviewAction)

		// Protected endpoints (JWT required)
		protected := api.Group("")
		protected.Use(middleware.AuthMiddleware(cfg.JWTSecret))
		{
			protected.GET("/auth/me", authHandler.Me)

			master := protected.Group("/master")
			{
				master.GET("/entities", masterHandler.GetEntities)
				master.GET("/divisions", masterHandler.GetDivisions)
				master.GET("/superiors", masterHandler.GetSuperiors)
			}

			protected.GET("/documents", masterHandler.GetDocuments)

			// Lending Requests & Workflow
			lending := protected.Group("/lending-requests")
			{
				lending.POST("", middleware.RequireRoles(models.RoleRequestor), lendingHandler.CreateRequest)
				lending.GET("", lendingHandler.ListRequests)
				lending.GET("/:id", lendingHandler.GetRequestDetail)

				lending.POST("/:id/superior-action", middleware.RequireRoles(models.RoleSuperior), lendingHandler.SuperiorAction)
				lending.POST("/:id/custody-approval", middleware.RequireRoles(models.RoleCustody), lendingHandler.CustodyApproval)
				lending.PUT("/:id/items-status", middleware.RequireRoles(models.RoleCustody), lendingHandler.UpdateItemsStatus)
				lending.POST("/:id/items/:itemId/receive", middleware.RequireRoles(models.RoleRequestor), lendingHandler.ReceiveItem)
			}

			// Reports
			protected.GET("/reports/lending", reportHandler.GetLendingReport)

			// Notifications
			notifications := protected.Group("/notifications")
			{
				notifications.GET("", notificationHandler.ListNotifications)
				notifications.PATCH("/read-all", notificationHandler.MarkAllAsRead)
				notifications.PATCH("/:id/read", notificationHandler.MarkAsRead)
			}
		}
	}

	return router
}
