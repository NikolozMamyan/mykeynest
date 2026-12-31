<?php

namespace App\Tests\Service;

use App\Service\CredentialUrlPolicy;
use App\Service\SiteIconImage;
use App\Service\SiteIcons;
use PHPUnit\Framework\TestCase;
use Symfony\Bridge\PhpUnit\ClockMock;
use Symfony\Bridge\PhpUnit\DnsMock;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\Filesystem\Filesystem;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\NoPrivateNetworkHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * @group dns-sensitive
 * @group time-sensitive
 */
final class SiteIconsTest extends TestCase
{
    /** A blue square of 64 pixels */
    private const PIXELS = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAACXBIWXMAAA7EAAAOxAGVKw4bAAAAUElEQVRo3u3PQQ0AMAgEsGMyUYwsVOxB0jpopSeXvRwnICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAg8N8C6ZIBovioIb0AAAAASUVORK5CYII=';

    private string $public;
    private ArrayAdapter $cache;
    /** @var list<string> */
    private array $asked = [];

    public static function setUpBeforeClass(): void
    {
        DnsMock::register(SiteIcons::class);
        DnsMock::register(NoPrivateNetworkHttpClient::class);
        ClockMock::register(SiteIcons::class);
    }

    protected function setUp(): void
    {
        $this->public = sys_get_temp_dir().'/mykeynest-icons-'.bin2hex(random_bytes(6));
        $this->cache = new ArrayAdapter();
        DnsMock::withMockedHosts([
            'www.boutique.fr' => [['type' => 'A', 'ip' => '93.184.216.34']],
            'boutique.fr' => [['type' => 'A', 'ip' => '93.184.216.34']],
            'www.interne.fr' => [['type' => 'A', 'ip' => '10.0.0.5']],
        ]);
    }

    protected function tearDown(): void
    {
        (new Filesystem())->remove($this->public);
        DnsMock::withMockedHosts([]);
    }

    /** @dataProvider savedAddresses */
    public function testOnlyPublicWebsitesHaveALogo(?string $saved, ?string $host): void
    {
        self::assertSame($host, $this->icons(new MockHttpClient())->host($saved));
    }

    public static function savedAddresses(): iterable
    {
        yield ['https://www.boutique.fr/connexion?next=/', 'boutique.fr'];
        yield ['accounts.boutique.co.uk', 'accounts.boutique.co.uk'];
        yield ['192.168.1.10', null];
        yield ['https://[::1]/', null];
        yield ['localhost', null];
        yield ['nas.local', null];
        yield ['routeur.lan', null];
        yield ['Mon application', null];
        yield [null, null];
    }

    /** @requires extension gd */
    public function testTheLogoOfTheSiteIsKeptAndAskedOnlyOnce(): void
    {
        $icons = $this->icons($this->site([
            'https://www.boutique.fr/' => '<html><head><link rel="icon" href="/petit.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="img/logo.png?v=2"></head>',
            'https://www.boutique.fr/img/logo.png?v=2' => base64_decode(self::PIXELS),
        ]));

        $logo = $icons->find(['boutique.fr'])['boutique.fr'];
        self::assertIsArray($logo);
        self::assertFalse($logo['plain']);
        self::assertFileExists($this->public.'/'.$logo['path']);
        self::assertStringNotContainsString('boutique', $logo['path'], 'The address of the picture must not name the site.');
        self::assertSame($logo, $icons->known('boutique.fr'));
        self::assertNotContains('https://www.boutique.fr/petit.svg', $this->asked);

        $asked = count($this->asked);
        self::assertSame(['boutique.fr' => $logo], $icons->find(['boutique.fr']));
        self::assertCount($asked, $this->asked);
    }

    public function testASiteWithoutALogoIsAskedAgainLessAndLessOften(): void
    {
        $icons = $this->icons($this->site([]));
        $asks = function () use ($icons): bool {
            $before = count($this->asked);
            self::assertSame(['boutique.fr' => null], $icons->find(['boutique.fr']));

            return count($this->asked) > $before;
        };

        self::assertTrue($asks());
        foreach ([3600, 86400, 7 * 86400, 7 * 86400] as $wait) {
            ClockMock::sleep($wait - 60);
            self::assertFalse($asks(), sprintf('Asked again before %d seconds.', $wait));
            ClockMock::sleep(61);
            self::assertTrue($asks(), sprintf('Not asked again after %d seconds.', $wait));
        }
    }

    public function testTheInternalNetworkIsNeverReached(): void
    {
        $icons = $this->icons(new NoPrivateNetworkHttpClient($this->site([
            'https://www.boutique.fr/' => '<link rel="apple-touch-icon" href="https://169.254.169.254/latest/meta-data">',
            'https://www.boutique.fr/apple-touch-icon.png' => new MockResponse('', ['http_code' => 302, 'response_headers' => ['Location' => 'http://127.0.0.1:6379/']]),
        ])));

        self::assertSame(['interne.fr' => null, 'boutique.fr' => null], $icons->find(['interne.fr', 'boutique.fr']));
        self::assertNotSame([], $this->asked);
        self::assertSame([], preg_grep('~interne|169\.254|127\.0~', $this->asked));
        self::assertDirectoryDoesNotExist($this->public);
    }

    /** @param array<string, string|MockResponse> $pages */
    private function site(array $pages): MockHttpClient
    {
        return new MockHttpClient(function (string $method, string $url) use ($pages): MockResponse {
            $this->asked[] = $url;
            $page = $pages[$url] ?? new MockResponse('', ['http_code' => 404]);

            return $page instanceof MockResponse ? $page : new MockResponse($page);
        });
    }

    private function icons(HttpClientInterface $client): SiteIcons
    {
        return new SiteIcons($client, $this->cache, new CredentialUrlPolicy(), new SiteIconImage(), new Filesystem(), $this->public, 'secret');
    }
}
