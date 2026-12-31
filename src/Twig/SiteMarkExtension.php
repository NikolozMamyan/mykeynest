<?php

namespace App\Twig;

use App\Service\CredentialUrlPolicy;
use App\Service\SiteIcons;
use Twig\Extension\AbstractExtension;
use Twig\TwigFunction;

/**
 * Picture of a saved account: the logo of the site when this server has it (see
 * SiteIcons), otherwise a brand icon or the first letter on a colour of its own.
 */
final class SiteMarkExtension extends AbstractExtension
{
    public const TONES = 8;

    /** Domain => icon from the "brands" set of Font Awesome. */
    private const BRANDS = [
        'airbnb.com' => 'airbnb', 'amazon.com' => 'amazon', 'amazon.fr' => 'amazon', 'apple.com' => 'apple',
        'atlassian.com' => 'atlassian', 'atlassian.net' => 'atlassian', 'aws.amazon.com' => 'aws', 'behance.net' => 'behance',
        'bitbucket.org' => 'bitbucket', 'cloudflare.com' => 'cloudflare', 'digitalocean.com' => 'digital-ocean',
        'discord.com' => 'discord', 'docker.com' => 'docker', 'dribbble.com' => 'dribbble', 'dropbox.com' => 'dropbox',
        'ebay.com' => 'ebay', 'ebay.fr' => 'ebay', 'etsy.com' => 'etsy', 'evernote.com' => 'evernote',
        'facebook.com' => 'facebook-f', 'figma.com' => 'figma', 'github.com' => 'github', 'gitlab.com' => 'gitlab',
        'gmail.com' => 'google', 'google.com' => 'google', 'google.fr' => 'google', 'hubspot.com' => 'hubspot',
        'icloud.com' => 'apple', 'instagram.com' => 'instagram', 'intercom.com' => 'intercom', 'linkedin.com' => 'linkedin-in',
        'live.com' => 'microsoft', 'mailchimp.com' => 'mailchimp', 'medium.com' => 'medium', 'meta.com' => 'meta',
        'microsoft.com' => 'microsoft', 'microsoftonline.com' => 'microsoft', 'npmjs.com' => 'npm', 'office.com' => 'microsoft',
        'outlook.com' => 'microsoft', 'patreon.com' => 'patreon', 'paypal.com' => 'paypal',
        'pinterest.com' => 'pinterest-p', 'pinterest.fr' => 'pinterest-p', 'playstation.com' => 'playstation',
        'reddit.com' => 'reddit-alien', 'salesforce.com' => 'salesforce', 'shopify.com' => 'shopify', 'skype.com' => 'skype',
        'slack.com' => 'slack', 'snapchat.com' => 'snapchat', 'soundcloud.com' => 'soundcloud', 'spotify.com' => 'spotify',
        'squarespace.com' => 'squarespace', 'steampowered.com' => 'steam-symbol', 'stripe.com' => 'stripe-s', 'telegram.org' => 'telegram',
        'tiktok.com' => 'tiktok', 'trello.com' => 'trello', 'twitch.tv' => 'twitch',
        'twitter.com' => 'twitter', 'uber.com' => 'uber', 'vimeo.com' => 'vimeo-v', 'whatsapp.com' => 'whatsapp',
        'wix.com' => 'wix', 'wordpress.com' => 'wordpress', 'wordpress.org' => 'wordpress', 'x.com' => 'twitter',
        'xbox.com' => 'xbox', 'yahoo.com' => 'yahoo', 'yahoo.fr' => 'yahoo', 'yelp.com' => 'yelp', 'youtube.com' => 'youtube',
    ];

    public function __construct(
        private readonly CredentialUrlPolicy $credentialUrls,
        private readonly SiteIcons $icons,
    ) {
    }

    public function getFunctions(): array
    {
        return [
            new TwigFunction('site_mark', [$this, 'mark']),
            new TwigFunction('site_url', [$this, 'url']),
            new TwigFunction('site_brands', static fn (): array => self::BRANDS),
        ];
    }

    /** @return array{logo: ?array{path: string, plain: bool}, site: ?string, icon: ?string, letter: string, tone: int} site: where a logo may be found */
    public function mark(?string $name, ?string $domain = null): array
    {
        $host = $this->host($domain);
        $label = trim((string) $name) !== '' ? trim((string) $name) : $host;
        $site = $this->icons->host($domain);

        return [
            'logo' => $site === null ? null : $this->icons->known($site),
            'site' => $site,
            'icon' => $this->brand($host),
            'letter' => $label === '' ? '?' : mb_strtoupper(mb_substr($label, 0, 1)),
            'tone' => $this->tone($host !== '' ? $host : mb_strtolower($label)),
        ];
    }

    /** Where "Open" leads, or null for an application without a web address. */
    public function url(?string $domain, ?string $loginUrl = null): ?string
    {
        $url = $this->credentialUrls->normalize($loginUrl) ?? $this->credentialUrls->normalize($domain);
        $host = $url === null ? '' : trim((string) parse_url($url, PHP_URL_HOST), '[]');

        return $host === 'localhost' || str_contains($host, '.') || str_contains($host, ':') ? $url : null;
    }

    private function host(?string $domain): string
    {
        $host = preg_replace('~^[a-z][a-z0-9+.-]*://~i', '', trim((string) $domain));
        $host = preg_replace('~[/?#:].*$~', '', (string) $host);

        return preg_replace('~^www\.~', '', mb_strtolower((string) $host)) ?? '';
    }

    private function brand(string $host): ?string
    {
        while (str_contains($host, '.')) {
            if (isset(self::BRANDS[$host])) {
                return self::BRANDS[$host];
            }
            $host = substr($host, strpos($host, '.') + 1);
        }

        return null;
    }

    /** Same sum as in site_preview_controller.js, so a preview keeps its colour once saved. */
    private function tone(string $key): int
    {
        return array_sum(unpack('C*', $key) ?: []) % self::TONES;
    }
}
