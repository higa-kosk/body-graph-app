package mailer

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/smtp"
	"os"
	"strings"
	"sync"
	"time"
)

// Sender: メール送信手段を抽象化するインターフェース
// 今後SES/SendGrid/別SMTPに切り替える時はこの実装を差替える
type Sender interface {
	SendOTP(ctx context.Context, toEmail, code string) error
}

func parseBoolEnv(key string) bool {
	switch strings.ToLower(strings.TrimSpace(os.Getenv(key))) {
	case "1", "true", "yes", "on":
		return true
	default:
		return false
	}
}

// NewFromEnvは環境変数MAIL_SENDERに応じて適切な送信ドライバを返す
// 未指定時は安全の為、標準出力ログ（開発用）にフォールバック
func NewFromEnv() (Sender, error) {
	driver := strings.ToLower(strings.TrimSpace(os.Getenv("MAIL_DRIVER")))
	from := strings.TrimSpace(os.Getenv("MAIL_FROM"))
	isProd := strings.EqualFold(strings.TrimSpace(os.Getenv("APP_ENV")), "production")

	switch driver {
	case "resend":
		apiKey := strings.TrimSpace(os.Getenv("RESEND_API_KEY"))
		if apiKey == "" || from == "" {
			return nil, errors.New("RESEND_API_KEY and MAIL_FROM are required when MAIL_DRIVER=resend")
		}
		return &ResendSender{
			APIKey: apiKey,
			From:   from,
			Client: &http.Client{Timeout: 10 * time.Second},
		}, nil

	case "smtp":
		host := strings.TrimSpace(os.Getenv("SMTP_HOST"))
		port := strings.TrimSpace(os.Getenv("SMTP_PORT"))
		user := strings.TrimSpace(os.Getenv("SMTP_USER"))
		pass := strings.TrimSpace(os.Getenv("SMTP_PASS"))
		if port == "" {
			port = "587"
		}
		if host == "" || from == "" {
			return nil, errors.New("SMTP_HOST and MAIL_FROM are required when MAIL_DRIVER=smtp")
		}

		// 本番環境ではTLS接続を強制（開発環境はSMTP_REQUIRE_TLSで任意指定可能）
		requireTLS := isProd || parseBoolEnv("SMTP_REQUIRE_TLS")

		return &SMTPSender{
			Host:       host,
			Port:       port,
			User:       user,
			Pass:       pass,
			From:       from,
			RequireTLS: requireTLS,
			Timeout:    10 * time.Second,
		}, nil

	case "", "log":
		if isProd {
			return nil, errors.New("MAIL_DRIVER=log is not allowed in production")
		}
		return &LogSender{}, nil

	default:
		return nil, fmt.Errorf("unsupported MAIL_SENDER: %s", driver)
	}
}

func buildOTPMessage(code string) (subject, textBody string) {
	subject = "【Body Graph】認証コードのお知らせ"
	textBody = fmt.Sprintf(
		"Body Graphをご利用いただき、ありがとうございます。\n\n"+
			"認証コード： %s\n\n"+
			"※このコードの有効期限は10分間です。\n"+
			"※このメールは送信専用のメールアドレスから送信している為、\nご返信いただいても回答できない事をご了承下さいませ\n"+
			"※心当たりがない場合は、このメールを破棄してください。\n",
		code,
	)
	return subject, textBody
}

// --- 1. Resend API 実装 ---

type ResendSender struct {
	APIKey string
	From   string
	Client *http.Client
}

func (s *ResendSender) SendOTP(ctx context.Context, toEmail, code string) error {
	subject, textBody := buildOTPMessage(code)

	payload := map[string]any{
		"from":    s.From, // 例："Body Graph <noreply@higa-kosk.works>"
		"to":      []string{toEmail},
		"subject": subject,
		"text":    textBody,
	}
	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("marshal resend payload: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.resend.com/emails", bytes.NewReader(bodyBytes))
	if err != nil {
		return fmt.Errorf("create resend request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+s.APIKey)
	req.Header.Set("Content-Type", "application/json")

	resp, err := s.Client.Do(req)
	if err != nil {
		return fmt.Errorf("send resend request: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		return fmt.Errorf("resend api error (status=%d): %s", resp.StatusCode, string(respBody))
	}
	return nil
}

// --- 2. 汎用SMTP実装（将来の切り替え用） ---

type SMTPSender struct {
	Host       string
	Port       string
	User       string
	Pass       string
	From       string
	RequireTLS bool
	Timeout    time.Duration
}

func sanitizeHeaderValue(v string) string {
	return strings.NewReplacer("\r", "", "\n", "").Replace(strings.TrimSpace(v))
}

func (s *SMTPSender) SendOTP(ctx context.Context, toEmail, code string) error {
	timeout := s.Timeout
	if timeout <= 0 {
		timeout = 10 * time.Second
	}
	sendCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	subject, textBody := buildOTPMessage(code)
	safeFrom := sanitizeHeaderValue(s.From)
	safeTo := sanitizeHeaderValue(toEmail)
	safeSubject := sanitizeHeaderValue(subject)

	msg := strings.Join([]string{
		fmt.Sprintf("From: %s", safeFrom),
		fmt.Sprintf("To: %s", safeTo),
		fmt.Sprintf("Subject: %s", safeSubject),
		"MIME-Version: 1.0",
		"Content-Type: text/plain; charset=UTF-8",
		"",
		textBody,
	}, "\r\n")

	addr := net.JoinHostPort(s.Host, s.Port)
	tlsConfig := &tls.Config{
		ServerName: s.Host,
		MinVersion: tls.VersionTLS12,
	}

	var (
		connMu sync.Mutex
		conn   net.Conn
		closed bool
	)

	setConn := func(c net.Conn) bool {
		connMu.Lock()
		defer connMu.Unlock()
		if closed {
			_ = c.Close()
			return false
		}
		conn = c
		return true
	}

	stopAfterFunc := context.AfterFunc(sendCtx, func() {
		connMu.Lock()
		closed = true
		c := conn
		connMu.Unlock()
		if c != nil {
			_ = c.Close()
		}
	})
	defer stopAfterFunc()

	var client *smtp.Client
	var err error

	// ポート465は暗黙的TLS（SMTPS）、それ以外はTCP接続後にSTARTTLSを試行
	if s.Port == "465" {
		dialer := &tls.Dialer{Config: tlsConfig}
		tlsConn, dialErr := dialer.DialContext(sendCtx, "tcp", addr)
		if err != nil {
			return fmt.Errorf("smtp tls dial: %w", dialErr)
		}
		if !setConn(tlsConn) {
			return fmt.Errorf("smtp send mail canceled: %w", sendCtx.Err())
		}

		client, err = smtp.NewClient(conn, s.Host)
		if err != nil {
			_ = tlsConn.Close()
			return fmt.Errorf("smtp new client: %w", err)
		}
	} else {
		var dialer net.Dialer
		tcpConn, dialErr := dialer.DialContext(sendCtx, "tcp", addr)
		if dialErr != nil {
			return fmt.Errorf("smtp dial: %w", dialErr)
		}
		if !setConn(tcpConn) {
			return fmt.Errorf("smtp send mail canceled: %w", sendCtx.Err())
		}

		client, err = smtp.NewClient(conn, s.Host)
		if err != nil {
			_ = tcpConn.Close()
			return fmt.Errorf("smtp new client: %w", err)
		}

		if ok, _ := client.Extension("STARTTLS"); ok {
			if err := client.StartTLS(tlsConfig); err != nil {
				_ = client.Close()
				return fmt.Errorf("smtp starttls: %w", err)
			}
		} else if s.RequireTLS {
			_ = client.Close()
			return errors.New("smtp server does not support STARTTLS while TLS is required")
		}
	}
	defer func() {
		if client != nil {
			_ = client.Quit()
		}
	}()

	if s.User != "" && s.Pass != "" {
		tlsOK, _ := client.Extension("AUTH")
		if s.RequireTLS && !tlsOK {
			return errors.New("smtp AUTH not advertised")
		}
		auth := smtp.PlainAuth("", s.User, s.Pass, s.Host)
		if err := client.Auth(auth); err != nil {
			return fmt.Errorf("smtp auth: %w", err)
		}
	}

	if err := client.Mail(safeFrom); err != nil {
		return fmt.Errorf("smtp mail from: %w", err)
	}
	if err := client.Rcpt(safeTo); err != nil {
		return fmt.Errorf("smtp rcpt tp: %w", err)
	}

	w, err := client.Data()
	if err != nil {
		return fmt.Errorf("smtp data: %w", err)
	}
	if _, err := w.Write([]byte(msg)); err != nil {
		_ = w.Close()
		return fmt.Errorf("smtp write body: %w", err)
	}
	if err := w.Close(); err != nil {
		return fmt.Errorf("smtp close body: %w", err)
	}

	if sendCtx.Err() != nil {
		return fmt.Errorf("smtp send mail timed out or canceled: %w", sendCtx.Err())
	}
	return nil
}

// --- 3. 開発用ログ出力実装 ---

type LogSender struct{}

func (s *LogSender) SendOTP(_ context.Context, toEmail, code string) error {
	log.Printf("[DEV OTP MAIL] to=%s code=%s", toEmail, code)
	return nil
}
