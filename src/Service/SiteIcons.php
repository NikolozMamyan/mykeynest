<?php

namespace App\Service;

use Psr\Cache\CacheItemPoolInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Filesystem\Filesystem;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * The logo of the websites people save. This server asks the website itself and
 * keeps the picture: the person's browser never contacts the sites of their vault,
 * and no favicon service learns which accounts exist.
 */
final class SiteIcons
{
    public const MAX_HOSTS = 12;
    private const FOLDER = 'uploads/site-icons';
    /** A site without a logo was perhaps only slow: ask it again after an hour, a day, then every week. */
    private const RETRY_AFTER = [3600, 86400, 7 * 86400];
    /** Seconds for one request of the browser, and for one step of the search. */
    private const PATIENCE = 8.0;
    private const STEP = 3.5;
    private const PAGE_BYTES = 400_000;
    private const ICON_BYTES = 600_000;
    /** Enough pixels to stop looking for a better picture. */
    private const GOOD_SIZE = 96;
    private const RESERVED = ['local', 'localhost', 'internal', 'lan', 'home', 'corp', 'test', 'example', 'invalid', 'onion', 'arpa'];
    private const SECOND_LEVEL = ['co', 'com', 'gouv', 'gov', 'asso', 'org', 'net', 'ac', 'edu'];

    public function __construct(
        #[Autowire(service: 'app.public_http_client', lazy: true)] private readonly HttpClientInterface $client,
        private readonly CacheItemPoolInterface $cache,
        private readonly CredentialUrlPolicy $urls,
        private readonly SiteIconImage $images,
        private readonly Filesystem $files,
        #[Autowire('%kernel.project_dir%/public')] private readonly string $publicDir,
        #[Autowire('%kernel.secret%')] private readonly string $secret,
    ) {
    }

    /** The public website behind what was saved, or null for an application, an IP address... */
    public function host(?string $domain): ?string
    {
        $host = $this->urls->hostname($domain);
        if (strlen($host) > 253 || filter_var($host, FILTER_VALIDATE_IP) !== false
            || !preg_match('/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)$/', $host)) {
            return null;
        }

        return in_array(substr($host, strrpos($host, '.') + 1), self::RESERVED, true) ? null : $host;
    }

    /** @return array{path: string, plain: bool}|null plain: the original file, to be shown on white */
    public function known(string $host): ?array
    {
        foreach (['png' => false, 'ico' => true] as $extension => $plain) {
            $path = $this->path($host, $extension);
            if (is_file($this->publicDir.'/'.$path)) {
                return ['path' => $path, 'plain' => $plain];
            }
        }

        return null;
    }

    /**
     * Looks for the missing logos, all the sites at the same time.
     *
     * @param list<string> $hosts
     * @return array<string, array{path: string, plain: bool}|null> without the sites there was no time for
     */
    public function find(array $hosts): array
    {
        $deadline = microtime(true) + self::PATIENCE;
        $found = [];
        $wanted = [];
        foreach (array_slice(array_unique($hosts), 0, self::MAX_HOSTS) as $host) {
            $found[$host] = $this->known($host);
            if ($found[$host] !== null || ($this->cache->getItem($this->missingKey($host))->get()['next'] ?? 0) > time()) {
                continue;
            }
            // One name server that does not answer can use up the time: the others wait for the next visit.
            if (microtime(true) > $deadline - self::STEP) {
                unset($found[$host]);
            } else {
                $wanted[$host] = array_values(array_filter($this->addresses($host), static fn (string $address): bool => gethostbynamel($address) !== false));
            }
        }

        foreach ([0, 1] as $attempt) {
            $sources = array_filter(array_map(static fn (array $addresses): ?string => $addresses[$attempt] ?? null, $wanted));
            $sources = array_diff_key($sources, array_filter($found));
            foreach ($this->download($sources, $deadline) as $host => $bytes) {
                $found[$host] = $this->store($host, $bytes);
            }
        }

        foreach (array_keys(array_diff_key($wanted, array_filter($found))) as $host) {
            $missing = $this->cache->getItem($this->missingKey($host));
            $tries = $missing->get()['tries'] ?? 0;
            $next = time() + self::RETRY_AFTER[min($tries, count(self::RETRY_AFTER) - 1)];
            $this->cache->save($missing->set(['tries' => $tries + 1, 'next' => $next])->expiresAfter(30 * 86400));
        }

        return $found;
    }

    /**
     * @param array<string, string> $sources host to illustrate => host to ask
     * @return array<string, string> host => bytes of its best icon
     */
    private function download(array $sources, float $deadline): array
    {
        $pages = $this->fetch(array_map(static fn (string $source): string => 'https://'.$source.'/', $sources), self::PAGE_BYTES, true, $deadline);
        $links = [];
        foreach ($sources as $host => $source) {
            [$html, $url] = $pages[$host] ?? ['', 'https://'.$source.'/'];
            $links[$host] = $this->links($html, $url);
        }

        $best = [];
        $sizes = [];
        for ($round = 0; $round < 4; ++$round) {
            $next = array_filter(array_map(static fn (array $urls): ?string => $urls[$round] ?? null, $links));
            $next = array_diff_key($next, array_filter($sizes, static fn (int $size): bool => $size >= self::GOOD_SIZE));
            foreach ($this->fetch($next, self::ICON_BYTES, false, $deadline) as $host => [$bytes]) {
                $size = $this->images->size($bytes);
                if ($size > ($sizes[$host] ?? 15)) {
                    [$best[$host], $sizes[$host]] = [$bytes, $size];
                }
            }
        }

        return $best;
    }

    /** @return list<string> addresses of the icons of a page, the most promising first */
    private function links(string $html, string $pageUrl): array
    {
        $parts = parse_url($pageUrl);
        $origin = 'https://'.($parts['host'] ?? '');
        $scores = [];
        preg_match_all('/<link\b[^>]*>/i', $html, $tags);
        foreach ($tags[0] as $tag) {
            preg_match_all('/([a-z-]+)\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s"\'>]+))/i', $tag, $pairs, PREG_SET_ORDER | PREG_UNMATCHED_AS_NULL);
            $attributes = [];
            foreach ($pairs as $pair) {
                $attributes[strtolower($pair[1])] = html_entity_decode(trim($pair[2] ?? $pair[3] ?? $pair[4] ?? ''));
            }
            $rel = preg_split('/\s+/', strtolower($attributes['rel'] ?? ''));
            $touch = array_intersect($rel, ['apple-touch-icon', 'apple-touch-icon-precomposed']) !== [];
            $address = $this->absolute($attributes['href'] ?? '', $origin, (string) ($parts['path'] ?? '/'));
            $picture = ($attributes['type'] ?? '') !== 'image/svg+xml' && !preg_match('/\.svg(?:[?#]|$)/i', (string) $address);
            if ($address === null || !$picture || (!$touch && !in_array('icon', $rel, true))) {
                continue;
            }
            preg_match('/(\d+)x\d+/i', $attributes['sizes'] ?? '', $size);
            $scores[$address] = ($touch ? 200 : 0) + min(192, (int) ($size[1] ?? ($touch ? 180 : 32)));
        }
        arsort($scores);

        return array_values(array_unique([
            ...array_slice(array_keys($scores), 0, 2),
            $origin.'/apple-touch-icon.png',
            $origin.'/favicon.ico',
        ]));
    }

    private function absolute(string $href, string $origin, string $path): ?string
    {
        $url = match (true) {
            $href === '', str_starts_with($href, 'data:') => null,
            str_starts_with($href, '//') => 'https:'.$href,
            str_contains($href, '://') => preg_replace('~^http://~i', 'https://', $href),
            str_starts_with($href, '/') => $origin.$href,
            default => $origin.rtrim(substr($path, 0, (int) strrpos($path, '/')), '/').'/'.$href,
        };

        return $url !== null && str_starts_with(strtolower($url), 'https://') ? $url : null;
    }

    /**
     * @param array<string, string> $urls
     * @return array<string, array{string, string}> key => [body, final address]
     */
    private function fetch(array $urls, int $maxBytes, bool $headOnly, float $deadline): array
    {
        $seconds = min(self::STEP, $deadline - microtime(true));
        if ($urls === [] || $seconds < .3) {
            return [];
        }
        $responses = [];
        foreach ($urls as $key => $url) {
            try {
                $responses[] = $this->client->request('GET', $url, [
                    'user_data' => $key,
                    'headers' => [
                        'User-Agent' => 'Mozilla/5.0 (compatible; SiteIcon/1.0)',
                        'Accept' => $headOnly ? 'text/html,application/xhtml+xml' : 'image/png,image/webp,image/*;q=0.8',
                        'Accept-Language' => 'fr,en;q=0.8',
                    ],
                    'max_redirects' => 5,
                    'timeout' => $seconds,
                    'max_duration' => $seconds,
                    'buffer' => false,
                ]);
            } catch (ExceptionInterface) {
                // An address that cannot be asked has no logo.
            }
        }

        $bodies = [];
        $done = [];
        foreach ($this->client->stream($responses, $seconds) as $response => $chunk) {
            $key = (string) $response->getInfo('user_data');
            try {
                if ($chunk->isTimeout() || ($chunk->isFirst() && $response->getStatusCode() !== 200)) {
                    $response->cancel();
                    continue;
                }
                $bodies[$key] = ($bodies[$key] ?? '').$chunk->getContent();
                $long = strlen($bodies[$key]) > $maxBytes;
                if ($chunk->isLast() || ($headOnly && ($long || stripos($bodies[$key], '</head>') !== false))) {
                    $done[$key] = [$bodies[$key], (string) $response->getInfo('url')];
                }
                if ($long || (isset($done[$key]) && !$chunk->isLast())) {
                    $response->cancel();
                }
            } catch (ExceptionInterface) {
                $response->cancel();
            }
        }

        return $done;
    }

    /** @return array{path: string, plain: bool}|null */
    private function store(string $host, string $bytes): ?array
    {
        $picture = $this->images->compose($bytes);
        $path = $this->path($host, $picture === null ? 'ico' : 'png');
        try {
            $this->files->dumpFile($this->publicDir.'/'.$path, $picture ?? $bytes);
        } catch (\Throwable) {
            return null;
        }

        return ['path' => $path, 'plain' => $picture === null];
    }

    /** The name says nothing about the site to someone who would guess addresses. */
    private function path(string $host, string $extension): string
    {
        return sprintf('%s/%s.%s', self::FOLDER, substr(hash_hmac('sha256', $host, $this->secret), 0, 32), $extension);
    }

    private function missingKey(string $host): string
    {
        return 'site_icon_missing.'.hash('sha256', $host);
    }

    /**
     * Where to ask: a site answers more often at www, and a sign-in address such as
     * accounts.shop.com often has no logo of its own.
     *
     * @return array{string, string}
     */
    private function addresses(string $host): array
    {
        $labels = explode('.', $host);
        $site = implode('.', array_slice($labels, in_array($labels[count($labels) - 2], self::SECOND_LEVEL, true) ? -3 : -2));

        return $host === $site ? ['www.'.$host, $host] : [$host, 'www.'.$site];
    }
}
