<?php

namespace App\Service;

use Dompdf\Dompdf;
use Dompdf\Options;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Email;
use Twig\Environment;

class MailerService
{
    private const DEFAULT_FROM_EMAIL = 'noreply@key-nest.com';
    private const DEFAULT_FROM_NAME = 'MYKEYNEST';

    public function __construct(
        private MailerInterface $mailer,
        private Environment $twig
    ) {
    }

    /** @param ?string $subject null: the title of the template, which is already in the language of the reader */
    public function send(
        string $to,
        ?string $subject,
        string $template,
        array $context = [],
        ?string $replyTo = null,
        ?string $pdfTemplate = null,
        ?string $pdfFilename = null
    ): void {
        $html = $this->twig->render($template, $context);
        $subject ??= $this->titleOf($html);
        $text = $this->buildTextBody($html);

        $email = (new Email())
            ->from(new Address(self::DEFAULT_FROM_EMAIL, self::DEFAULT_FROM_NAME))
            ->to($to)
            ->subject($subject)
            ->text($text)
            ->html($html);

        if ($replyTo !== null && filter_var($replyTo, FILTER_VALIDATE_EMAIL)) {
            $email->replyTo($replyTo);
        }

        if ($pdfTemplate !== null && $pdfFilename !== null) {
            $pdfContent = $this->generatePdfFromTemplate($pdfTemplate, $context);
            $email->attach($pdfContent, $pdfFilename, 'application/pdf');
        }

        $this->mailer->send($email);
    }

    public function sendHtml(
        string $to,
        string $subject,
        string $html,
        ?string $replyTo = null
    ): void {
        $text = $this->buildTextBody($html);

        $email = (new Email())
            ->from(new Address(self::DEFAULT_FROM_EMAIL, self::DEFAULT_FROM_NAME))
            ->to($to)
            ->subject($subject)
            ->text($text)
            ->html($html);

        if ($replyTo !== null && filter_var($replyTo, FILTER_VALIDATE_EMAIL)) {
            $email->replyTo($replyTo);
        }

        $this->mailer->send($email);
    }

    private function generatePdfFromTemplate(string $template, array $context): string
    {
        $html = $this->twig->render($template, $context);

        $options = new Options();
        $options->set('defaultFont', 'Arial');
        $options->set('isRemoteEnabled', true);

        $dompdf = new Dompdf($options);
        $dompdf->loadHtml($html);
        $dompdf->setPaper('A4', 'portrait');
        $dompdf->render();

        return $dompdf->output();
    }

    private function buildTextBody(string $html): string
    {
        // What is not read: the head, the comments for Outlook, the hidden summary, the line breaks of the source.
        $text = preg_replace(['~<head\b.*?</head>~is', '~<style\b.*?</style>~is', '~<!--.*?-->~s', '~<div\b[^>]*display:\s*none.*?</div>~is', '~<span\b[^>]*aria-hidden="true".*?</span>~is', '~\s+~u'], ['', '', '', '', '', ' '], $html) ?? $html;
        $text = preg_replace_callback('~<a\b[^>]*\bhref="([^"]*)"[^>]*>(.*?)</a>~is', static function (array $link): string {
            $label = trim(strip_tags($link[2]));
            $url = preg_replace('~^mailto:~i', '', $link[1]);

            return $label === $url ? $label . ' ' : $label . ' : ' . $url . ' ';
        }, $text) ?? $text;
        $text = preg_replace(['~<(br|/p|/div|/h[1-6]|/li|/tr)\b[^>]*>~i', '~<(span|strong)\b[^>]*display:\s*block[^>]*>(.*?)</\1>~i', '~</td>~i', '~<li\b[^>]*>~i'], ["\n", "\n$2\n", ' ', '- '], $text) ?? $text;
        $text = str_replace("\u{a0}", ' ', html_entity_decode(strip_tags($text), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        $text = preg_replace(['~[ \t]+~', '~ ?\n ?~', '~\n{3,}~'], [' ', "\n", "\n\n"], $text) ?? $text;

        return trim($text);
    }

    private function titleOf(string $html): string
    {
        preg_match('~<title>(.*?)</title>~is', $html, $title);
        $subject = html_entity_decode($title[1] ?? '', ENT_QUOTES | ENT_HTML5, 'UTF-8');

        return trim((string) preg_replace('~\s+~u', ' ', $subject)) ?: self::DEFAULT_FROM_NAME;
    }
}
