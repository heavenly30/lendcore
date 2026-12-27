package services

import (
	"bytes"
	"context"
	"crypto/tls"
	"fmt"
	"html/template"
	"log"
	"net"
	"net/smtp"
	"strings"
	"time"

	"lendcore-backend/internal/config"
	"lendcore-backend/internal/models"
)

const (
	smtpDialTimeout    = 10 * time.Second
	smtpSessionTimeout = 20 * time.Second
)

// EmailDocumentRow represents one row inside the HTML email "Documents Borrowed" table.
type EmailDocumentRow struct {
	Index        int
	DocumentName string
	CompanyName  string
	ReturnDate   string
	ItemStatus   string
}

// LendingEmailPayload defines the content of a LendCore workflow notification email.
type LendingEmailPayload struct {
	ToEmail        string
	RecipientName  string
	Subject        string
	Message        string
	RequestNumber  string
	RequestorName  string
	CurrentStatus  string
	Documents      []EmailDocumentRow
	ShowItemStatus bool
	NotesTitle     string
	Notes          string
	ActionURL      string
}

// EmailService sends asynchronous HTML notification emails via SMTP.
type EmailService struct {
	cfg *config.Config
}

// NewEmailService constructs a new EmailService.
func NewEmailService(cfg *config.Config) *EmailService {
	return &EmailService{cfg: cfg}
}

type emailTemplateData struct {
	Subject        string
	RecipientName  string
	Message        string
	RequestNumber  string
	RequestorName  string
	CurrentStatus  string
	Documents      []EmailDocumentRow
	ShowItemStatus bool
	NotesTitle     string
	Notes          string
	ActionURL      string
}

var lendingEmailTmpl = template.Must(template.New("lending_email").Parse(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{{.Subject}}</title>
</head>
<body style="margin:0;padding:24px 12px;background-color:#EBF0F5;font-family:Arial,Helvetica,sans-serif;color:#1E293B;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:640px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:10px;overflow:hidden;">
    <tr>
      <td style="background-color:#7A322E;padding:18px 24px;">
        <div style="font-size:22px;font-weight:700;color:#FFFFFF;letter-spacing:-0.01em;">LendCore</div>
        <div style="font-size:12px;color:#F3E8E7;margin-top:2px;">Document Lending System</div>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <p style="margin:0 0 12px 0;font-size:14px;color:#1E293B;">Dear <strong>{{.RecipientName}}</strong>,</p>
        <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#334155;">{{.Message}}</p>

        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom:18px;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;">
          <tr>
            <td style="padding:10px 14px;font-size:13px;color:#334155;">
              <div><strong>Request Number:</strong> {{.RequestNumber}}</div>
              <div style="margin-top:4px;"><strong>Borrower's Name:</strong> {{.RequestorName}}</div>
              {{if .CurrentStatus}}
              <div style="margin-top:4px;"><strong>Latest Status:</strong> {{.CurrentStatus}}</div>
              {{end}}
            </td>
          </tr>
        </table>

        <div style="font-size:13px;font-weight:700;color:#7A322E;margin-bottom:8px;">Documents Borrowed</div>
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;border:1px solid #E2E8F0;border-radius:6px;overflow:hidden;">
          <thead>
            <tr style="background-color:#F8FAFC;">
              <th align="left" style="padding:10px 12px;border-bottom:1px solid #E2E8F0;font-size:12px;font-weight:700;color:#334155;width:36px;">#</th>
              <th align="left" style="padding:10px 12px;border-bottom:1px solid #E2E8F0;font-size:12px;font-weight:700;color:#334155;">Document Name</th>
              <th align="left" style="padding:10px 12px;border-bottom:1px solid #E2E8F0;font-size:12px;font-weight:700;color:#334155;">Company Name</th>
              <th align="left" style="padding:10px 12px;border-bottom:1px solid #E2E8F0;font-size:12px;font-weight:700;color:#334155;white-space:nowrap;">Return Date</th>
              {{if .ShowItemStatus}}
              <th align="left" style="padding:10px 12px;border-bottom:1px solid #E2E8F0;font-size:12px;font-weight:700;color:#334155;white-space:nowrap;">Status</th>
              {{end}}
            </tr>
          </thead>
          <tbody>
            {{if .Documents}}
              {{range .Documents}}
              <tr>
                <td style="padding:10px 12px;border-bottom:1px solid #E2E8F0;color:#64748B;font-size:13px;">{{.Index}}</td>
                <td style="padding:10px 12px;border-bottom:1px solid #E2E8F0;color:#1E293B;font-size:13px;font-weight:500;">{{.DocumentName}}</td>
                <td style="padding:10px 12px;border-bottom:1px solid #E2E8F0;color:#334155;font-size:13px;">{{.CompanyName}}</td>
                <td style="padding:10px 12px;border-bottom:1px solid #E2E8F0;color:#334155;font-size:13px;white-space:nowrap;">{{.ReturnDate}}</td>
                {{if $.ShowItemStatus}}
                <td style="padding:10px 12px;border-bottom:1px solid #E2E8F0;color:#1E293B;font-size:13px;font-weight:600;white-space:nowrap;">{{.ItemStatus}}</td>
                {{end}}
              </tr>
              {{end}}
            {{else}}
              <tr>
                <td colspan="{{if .ShowItemStatus}}5{{else}}4{{end}}" style="padding:12px;border-bottom:1px solid #E2E8F0;color:#64748B;text-align:center;">No documents listed.</td>
              </tr>
            {{end}}
          </tbody>
        </table>

        {{if .Notes}}
        <div style="margin:18px 0;padding:12px 14px;background-color:#FEF2F2;border:1px solid #FECACA;border-radius:6px;">
          <div style="font-size:12px;font-weight:700;color:#DC2626;margin-bottom:4px;">{{.NotesTitle}}</div>
          <div style="font-size:13px;color:#7F1D1D;line-height:1.5;">{{.Notes}}</div>
        </div>
        {{end}}

        <div style="margin-top:24px;text-align:center;">
          <a href="{{.ActionURL}}" style="display:inline-block;background-color:#7A322E;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:700;padding:11px 24px;border-radius:6px;">View Request</a>
        </div>

        <p style="margin:18px 0 0 0;font-size:12px;line-height:1.5;color:#64748B;word-break:break-all;">
          If the button above does not work, copy and paste this link into your browser:<br />
          <a href="{{.ActionURL}}" style="color:#7A322E;">{{.ActionURL}}</a>
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`))

// BuildEmailDocumentRows converts request item details into email table rows.
func BuildEmailDocumentRows(items []models.LendingRequestItemDetail) []EmailDocumentRow {
	rows := make([]EmailDocumentRow, 0, len(items))
	for i, item := range items {
		rows = append(rows, EmailDocumentRow{
			Index:        i + 1,
			DocumentName: item.DocumentName,
			CompanyName:  item.CompanyName,
			ReturnDate:   formatEmailReturnDate(item.DocumentCategory, item.ReturnDate),
			ItemStatus:   item.ItemStatus,
		})
	}
	return rows
}

func formatEmailReturnDate(category string, returnDate *string) string {
	if category == models.CategoryFotocopy || returnDate == nil || strings.TrimSpace(*returnDate) == "" {
		return "-"
	}
	raw := strings.TrimSpace(*returnDate)
	if parsed, err := time.Parse("2006-01-02", raw); err == nil {
		return parsed.Format("02/01/2006")
	}
	return raw
}

// SendLendingNotificationAsync dispatches an HTML email asynchronously without blocking the HTTP response.
func (s *EmailService) SendLendingNotificationAsync(payload LendingEmailPayload) {
	if s == nil || s.cfg == nil {
		return
	}
	toEmail := sanitizeHeader(payload.ToEmail)
	if toEmail == "" {
		return
	}

	go func(p LendingEmailPayload) {
		defer func() {
			if r := recover(); r != nil {
				log.Printf("[EMAIL PANIC RECOVERED] request=%s err=%v", p.RequestNumber, r)
			}
		}()

		p.ToEmail = toEmail
		htmlBody, err := buildLendingHTMLBody(p)
		if err != nil {
			log.Printf("[EMAIL ERROR] template render failed request=%s err=%v", p.RequestNumber, err)
			return
		}

		safeLinkLog := redactURLToken(p.ActionURL)

		if s.cfg.SMTPHost == "" || s.cfg.SMTPUsername == "" {
			if s.cfg.IsProduction() {
				log.Printf("[EMAIL SKIPPED - SMTP NOT CONFIGURED] request=%s subject=%q", p.RequestNumber, p.Subject)
			} else {
				log.Printf(
					"[EMAIL FALLBACK - SMTP NOT CONFIGURED] to=%s subject=%q request=%s link=%s",
					p.ToEmail,
					p.Subject,
					p.RequestNumber,
					p.ActionURL,
				)
			}
			return
		}

		fromEmail := sanitizeHeader(s.cfg.SMTPFromEmail)
		if fromEmail == "" {
			fromEmail = sanitizeHeader(s.cfg.SMTPUsername)
		}
		fromName := sanitizeHeader(s.cfg.SMTPFromName)
		if fromName == "" {
			fromName = "LendCore"
		}
		subject := sanitizeHeader(p.Subject)

		headers := []string{
			fmt.Sprintf("From: %s <%s>", fromName, fromEmail),
			fmt.Sprintf("To: <%s>", p.ToEmail),
			fmt.Sprintf("Subject: %s", subject),
			"MIME-Version: 1.0",
			`Content-Type: text/html; charset="UTF-8"`,
		}
		rawMsg := strings.Join(headers, "\r\n") + "\r\n\r\n" + htmlBody

		if err := sendMailWithTimeout(s.cfg.SMTPHost, s.cfg.SMTPPort, s.cfg.SMTPUsername, s.cfg.SMTPPassword, fromEmail, p.ToEmail, []byte(rawMsg)); err != nil {
			log.Printf("[EMAIL ERROR] request=%s subject=%q err=%v", p.RequestNumber, subject, err)
			return
		}

		if s.cfg.IsProduction() {
			log.Printf("[EMAIL SENT] request=%s subject=%q link=%s", p.RequestNumber, subject, safeLinkLog)
		} else {
			log.Printf("[EMAIL SENT] to=%s subject=%q request=%s link=%s", p.ToEmail, subject, p.RequestNumber, safeLinkLog)
		}
	}(payload)
}

func sendMailWithTimeout(host, port, username, password, from, to string, msg []byte) error {
	addr := net.JoinHostPort(host, port)
	dialer := &net.Dialer{Timeout: smtpDialTimeout}

	ctx, cancel := context.WithTimeout(context.Background(), smtpDialTimeout)
	defer cancel()

	conn, err := dialer.DialContext(ctx, "tcp", addr)
	if err != nil {
		return fmt.Errorf("smtp dial failed: %w", err)
	}
	if err := conn.SetDeadline(time.Now().Add(smtpSessionTimeout)); err != nil {
		_ = conn.Close()
		return fmt.Errorf("smtp deadline failed: %w", err)
	}

	client, err := smtp.NewClient(conn, host)
	if err != nil {
		_ = conn.Close()
		return fmt.Errorf("smtp client init failed: %w", err)
	}
	defer func() {
		_ = client.Close()
	}()

	if ok, _ := client.Extension("STARTTLS"); ok {
		tlsConfig := &tls.Config{
			ServerName: host,
			MinVersion: tls.VersionTLS12,
		}
		if err := client.StartTLS(tlsConfig); err != nil {
			return fmt.Errorf("smtp starttls failed: %w", err)
		}
	}

	auth := smtp.PlainAuth("", username, password, host)
	if err := client.Auth(auth); err != nil {
		return fmt.Errorf("smtp auth failed: %w", err)
	}

	if err := client.Mail(from); err != nil {
		return fmt.Errorf("smtp MAIL FROM failed: %w", err)
	}
	if err := client.Rcpt(to); err != nil {
		return fmt.Errorf("smtp RCPT TO failed: %w", err)
	}

	w, err := client.Data()
	if err != nil {
		return fmt.Errorf("smtp DATA failed: %w", err)
	}
	if _, err := w.Write(msg); err != nil {
		_ = w.Close()
		return fmt.Errorf("smtp body write failed: %w", err)
	}
	if err := w.Close(); err != nil {
		return fmt.Errorf("smtp body close failed: %w", err)
	}

	return client.Quit()
}

func redactURLToken(rawURL string) string {
	idx := strings.Index(rawURL, "token=")
	if idx == -1 {
		return rawURL
	}
	prefix := rawURL[:idx]
	rest := rawURL[idx:]
	if amp := strings.IndexByte(rest, '&'); amp != -1 {
		return prefix + "token=[REDACTED]" + rest[amp:]
	}
	return prefix + "token=[REDACTED]"
}

func sanitizeHeader(value string) string {
	cleaned := strings.ReplaceAll(value, "\r", "")
	cleaned = strings.ReplaceAll(cleaned, "\n", "")
	return strings.TrimSpace(cleaned)
}

func buildLendingHTMLBody(p LendingEmailPayload) (string, error) {
	recipient := strings.TrimSpace(p.RecipientName)
	if recipient == "" {
		recipient = "User"
	}
	notesTitle := strings.TrimSpace(p.NotesTitle)
	if notesTitle == "" {
		notesTitle = "Reason / Notes"
	}

	data := emailTemplateData{
		Subject:        p.Subject,
		RecipientName:  recipient,
		Message:        p.Message,
		RequestNumber:  p.RequestNumber,
		RequestorName:  p.RequestorName,
		CurrentStatus:  strings.TrimSpace(p.CurrentStatus),
		Documents:      p.Documents,
		ShowItemStatus: p.ShowItemStatus,
		NotesTitle:     notesTitle,
		Notes:          strings.TrimSpace(p.Notes),
		ActionURL:      p.ActionURL,
	}

	var buf bytes.Buffer
	if err := lendingEmailTmpl.Execute(&buf, data); err != nil {
		return "", err
	}
	return buf.String(), nil
}
