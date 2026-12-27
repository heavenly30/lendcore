package services

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"time"

	"lendcore-backend/internal/config"
	"lendcore-backend/internal/models"
)

const overdueCheckInterval = 1 * time.Hour

type overdueItemRecord struct {
	ItemID           int64
	LendingRequestID int64
	RequestNumber    string
	RequestorID      int64
	RequestorName    string
	RequestorEmail   string
	CertificateNo    string
	DocumentName     string
	CompanyName      string
	ReturnDate       time.Time
}

type overdueCustodyUser struct {
	ID       int64
	FullName string
	Email    string
}

// StartOverdueScheduler runs an initial overdue check at startup and repeats every 1 hour until ctx is cancelled.
func StartOverdueScheduler(ctx context.Context, db *sql.DB, cfg *config.Config, emailSvc *EmailService) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("[OVERDUE SCHEDULER PANIC RECOVERED] %v", r)
		}
	}()

	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}

	log.Println("[OVERDUE SCHEDULER] Started (interval: 1h, timezone: Asia/Jakarta)")
	checkAndMarkOverdue(ctx, db, cfg, emailSvc, loc)

	ticker := time.NewTicker(overdueCheckInterval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			log.Println("[OVERDUE SCHEDULER] Stopped gracefully")
			return
		case <-ticker.C:
			checkAndMarkOverdue(ctx, db, cfg, emailSvc, loc)
		}
	}
}

func checkAndMarkOverdue(ctx context.Context, db *sql.DB, cfg *config.Config, emailSvc *EmailService, loc *time.Location) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("[OVERDUE CHECK PANIC RECOVERED] %v", r)
		}
	}()

	checkCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()

	todayJakarta := time.Now().In(loc).Format("2006-01-02")

	tx, err := db.BeginTx(checkCtx, nil)
	if err != nil {
		log.Printf("[OVERDUE SCHEDULER ERROR] failed to begin transaction: %v", err)
		return
	}
	defer func() {
		_ = tx.Rollback()
	}()

	rows, err := tx.QueryContext(checkCtx, `
		SELECT
			lri.id,
			lri.lending_request_id,
			lr.request_number,
			lr.requestor_id,
			lr.requestor_name,
			lr.requestor_email,
			doc.certificate_no,
			doc.document_name,
			doc.company_name,
			lri.return_date
		FROM lending_request_items lri
		JOIN lending_requests lr ON lr.id = lri.lending_request_id
		JOIN documents doc ON doc.id = lri.document_id
		WHERE lri.item_status = $1
		  AND lri.document_category = $2
		  AND lri.return_date IS NOT NULL
		  AND lri.return_date < $3::date
		  AND lr.status IN ('Approved', 'Borrowed')
		ORDER BY lri.lending_request_id ASC, lri.id ASC
		FOR UPDATE OF lri
	`, models.ItemStatusBorrowed, models.CategorySertifikatAsli, todayJakarta)
	if err != nil {
		log.Printf("[OVERDUE SCHEDULER ERROR] failed to query overdue items: %v", err)
		return
	}

	overdueItems := make([]overdueItemRecord, 0)
	for rows.Next() {
		var rec overdueItemRecord
		if err := rows.Scan(
			&rec.ItemID,
			&rec.LendingRequestID,
			&rec.RequestNumber,
			&rec.RequestorID,
			&rec.RequestorName,
			&rec.RequestorEmail,
			&rec.CertificateNo,
			&rec.DocumentName,
			&rec.CompanyName,
			&rec.ReturnDate,
		); err != nil {
			_ = rows.Close()
			log.Printf("[OVERDUE SCHEDULER ERROR] failed to scan overdue item: %v", err)
			return
		}
		overdueItems = append(overdueItems, rec)
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		log.Printf("[OVERDUE SCHEDULER ERROR] failed reading overdue rows: %v", err)
		return
	}
	_ = rows.Close()

	if len(overdueItems) == 0 {
		log.Printf("[OVERDUE SCHEDULER] Checked overdue items (%s): 0 updated", todayJakarta)
		return
	}

	type requestGroup struct {
		RequestID      int64
		RequestNumber  string
		RequestorID    int64
		RequestorName  string
		RequestorEmail string
		Items          []overdueItemRecord
	}

	groupedOrder := make([]int64, 0)
	grouped := make(map[int64]*requestGroup)

	for _, rec := range overdueItems {
		if _, err := tx.ExecContext(checkCtx, `
			UPDATE lending_request_items
			SET item_status = $1
			WHERE id = $2
		`, models.ItemStatusNotReturned, rec.ItemID); err != nil {
			log.Printf("[OVERDUE SCHEDULER ERROR] failed updating item %d to Not Returned: %v", rec.ItemID, err)
			return
		}

		grp, exists := grouped[rec.LendingRequestID]
		if !exists {
			grp = &requestGroup{
				RequestID:      rec.LendingRequestID,
				RequestNumber:  rec.RequestNumber,
				RequestorID:    rec.RequestorID,
				RequestorName:  rec.RequestorName,
				RequestorEmail: rec.RequestorEmail,
				Items:          make([]overdueItemRecord, 0, 1),
			}
			grouped[rec.LendingRequestID] = grp
			groupedOrder = append(groupedOrder, rec.LendingRequestID)
		}
		grp.Items = append(grp.Items, rec)
	}

	// Ensure parent requests are in Borrowed status while overdue items remain Not Returned.
	for _, reqID := range groupedOrder {
		if _, err := tx.ExecContext(checkCtx, `
			UPDATE lending_requests
			SET status = $1
			WHERE id = $2 AND status = 'Approved'
		`, models.RequestStatusBorrowed, reqID); err != nil {
			log.Printf("[OVERDUE SCHEDULER ERROR] failed syncing header status for request %d: %v", reqID, err)
			return
		}
	}

	custodyRows, err := tx.QueryContext(checkCtx, `
		SELECT id, full_name, email
		FROM users
		WHERE role = $1 AND is_active = TRUE
	`, models.RoleCustody)
	if err != nil {
		log.Printf("[OVERDUE SCHEDULER ERROR] failed querying custody users: %v", err)
		return
	}

	custodyUsers := make([]overdueCustodyUser, 0)
	for custodyRows.Next() {
		var cu overdueCustodyUser
		if err := custodyRows.Scan(&cu.ID, &cu.FullName, &cu.Email); err != nil {
			_ = custodyRows.Close()
			log.Printf("[OVERDUE SCHEDULER ERROR] failed scanning custody user: %v", err)
			return
		}
		custodyUsers = append(custodyUsers, cu)
	}
	if err := custodyRows.Err(); err != nil {
		_ = custodyRows.Close()
		log.Printf("[OVERDUE SCHEDULER ERROR] failed reading custody users: %v", err)
		return
	}
	_ = custodyRows.Close()

	for _, reqID := range groupedOrder {
		grp := grouped[reqID]
		reqNotifTitle := "[Legal System] Document Overdue Reminder"
		reqNotifMsg := fmt.Sprintf(
			"Pengingat: %d dokumen pada permohonan %s telah melewati tanggal pengembalian dan berstatus Not Returned.",
			len(grp.Items),
			grp.RequestNumber,
		)
		if _, err := tx.ExecContext(checkCtx, `
			INSERT INTO notifications (user_id, lending_request_id, title, message, is_read)
			VALUES ($1, $2, $3, $4, FALSE)
		`, grp.RequestorID, grp.RequestID, reqNotifTitle, reqNotifMsg); err != nil {
			log.Printf("[OVERDUE SCHEDULER ERROR] failed notifying requestor %d: %v", grp.RequestorID, err)
			return
		}

		custodyTitle := "[Legal System] Overdue Document Alert"
		custodyMsg := fmt.Sprintf(
			"Peringatan Overdue: %d dokumen pada permohonan %s (%s) melewati batas pengembalian dan diubah ke Not Returned.",
			len(grp.Items),
			grp.RequestNumber,
			grp.RequestorName,
		)
		for _, cu := range custodyUsers {
			if _, err := tx.ExecContext(checkCtx, `
				INSERT INTO notifications (user_id, lending_request_id, title, message, is_read)
				VALUES ($1, $2, $3, $4, FALSE)
			`, cu.ID, grp.RequestID, custodyTitle, custodyMsg); err != nil {
				log.Printf("[OVERDUE SCHEDULER ERROR] failed notifying custody %d: %v", cu.ID, err)
				return
			}
		}
	}

	if err := tx.Commit(); err != nil {
		log.Printf("[OVERDUE SCHEDULER ERROR] failed committing transaction: %v", err)
		return
	}

	if emailSvc != nil && cfg != nil {
		for _, reqID := range groupedOrder {
			grp := grouped[reqID]
			emailDocs := make([]EmailDocumentRow, 0, len(grp.Items))
			for idx, item := range grp.Items {
				emailDocs = append(emailDocs, EmailDocumentRow{
					Index:        idx + 1,
					DocumentName: fmt.Sprintf("%s (%s)", item.DocumentName, item.CertificateNo),
					CompanyName:  item.CompanyName,
					ReturnDate:   item.ReturnDate.Format("02/01/2006"),
					ItemStatus:   models.ItemStatusNotReturned,
				})
			}

			actionURL := fmt.Sprintf("%s/lending/%d", cfg.AppFrontendURL, grp.RequestID)

			emailSvc.SendLendingNotificationAsync(LendingEmailPayload{
				ToEmail:        grp.RequestorEmail,
				RecipientName:  grp.RequestorName,
				Subject:        "[Legal System] Document Overdue Reminder",
				Message:        fmt.Sprintf("The following document(s) in request %s have passed their return date and are now marked as Not Returned. Please return the original document(s) to Custody promptly.", grp.RequestNumber),
				RequestNumber:  grp.RequestNumber,
				RequestorName:  grp.RequestorName,
				CurrentStatus:  models.ItemStatusNotReturned,
				Documents:      emailDocs,
				ShowItemStatus: true,
				ActionURL:      actionURL,
			})

			for _, cu := range custodyUsers {
				emailSvc.SendLendingNotificationAsync(LendingEmailPayload{
					ToEmail:        cu.Email,
					RecipientName:  cu.FullName,
					Subject:        "[Legal System] Overdue Document Alert",
					Message:        fmt.Sprintf("Overdue alert: %d original document(s) borrowed by %s (%s) have passed their return date and were automatically marked as Not Returned.", len(grp.Items), grp.RequestorName, grp.RequestNumber),
					RequestNumber:  grp.RequestNumber,
					RequestorName:  grp.RequestorName,
					CurrentStatus:  models.ItemStatusNotReturned,
					Documents:      emailDocs,
					ShowItemStatus: true,
					ActionURL:      actionURL,
				})
			}
		}
	}

	log.Printf("[OVERDUE SCHEDULER] Checked overdue items (%s): %d updated across %d request(s)", todayJakarta, len(overdueItems), len(groupedOrder))
}
