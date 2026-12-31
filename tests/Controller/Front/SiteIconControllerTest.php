<?php

namespace App\Tests\Controller\Front;

use App\Controller\Front\SiteIconController;
use App\Entity\User;
use App\Service\CredentialUrlPolicy;
use App\Service\SiteIconImage;
use App\Service\SiteIcons;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\Asset\Packages;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\Filesystem\Filesystem;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Session\Session;
use Symfony\Component\HttpFoundation\Session\Storage\MockArraySessionStorage;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\RateLimiter\Storage\InMemoryStorage;
use Symfony\Component\Security\Core\Authentication\Token\Storage\TokenStorageInterface;
use Symfony\Component\Security\Core\Authentication\Token\UsernamePasswordToken;

final class SiteIconControllerTest extends KernelTestCase
{
    private RateLimiterFactory $limiter;
    private string $public;

    protected function setUp(): void
    {
        self::bootKernel();
        $user = (new User())->setEmail('icons@example.test')->setPassword('hashed');
        self::getContainer()->get(TokenStorageInterface::class)->setToken(new UsernamePasswordToken($user, 'main', $user->getRoles()));
        $this->limiter = new RateLimiterFactory(['id' => 'site_icons', 'policy' => 'fixed_window', 'limit' => 2, 'interval' => '10 minutes'], new InMemoryStorage());
        $this->public = sys_get_temp_dir().'/mykeynest-icons-'.bin2hex(random_bytes(6));
    }

    protected function tearDown(): void
    {
        (new Filesystem())->remove($this->public);
        parent::tearDown();
    }

    public function testKnownLogosAreGivenAndOtherNamesAreIgnored(): void
    {
        $icons = $this->icons();
        $path = 'uploads/site-icons/'.substr(hash_hmac('sha256', 'boutique.fr', 'secret'), 0, 32).'.png';
        (new Filesystem())->dumpFile($this->public.'/'.$path, 'picture');

        $response = $this->ask($icons, ['hosts' => ['https://www.boutique.fr/', '192.168.1.10', 'Mon application', ['boutique.fr'], 12]]);
        self::assertSame(200, $response->getStatusCode());
        self::assertSame(['boutique.fr' => ['src' => '/'.$path, 'plain' => false]], json_decode((string) $response->getContent(), true));

        self::assertSame('[]', $this->ask($icons, ['hosts' => 'boutique.fr'])->getContent());
    }

    public function testRequestsWithoutATokenOrTooManyOfThemAreRefused(): void
    {
        $icons = $this->icons();
        self::assertSame(403, $this->ask($icons, ['hosts' => []], 'wrong')->getStatusCode());
        self::assertSame([200, 200, 429], array_map(fn (): int => $this->ask($icons, ['hosts' => []])->getStatusCode(), range(1, 3)));
    }

    private function ask(SiteIcons $icons, array $body, ?string $token = null): JsonResponse
    {
        $container = self::getContainer();
        $request = Request::create('/app/site-icons', 'POST', content: json_encode($body));
        $request->setSession(new Session(new MockArraySessionStorage()));
        $container->get('request_stack')->push($request);
        $request->headers->set('X-CSRF-TOKEN', $token ?? $container->get('security.csrf.token_manager')->getToken('site_icons')->getValue());

        return $container->get(SiteIconController::class)($request, $icons, $container->get(Packages::class), $this->limiter);
    }

    private function icons(): SiteIcons
    {
        return new SiteIcons(new MockHttpClient(), new ArrayAdapter(), new CredentialUrlPolicy(), new SiteIconImage(), new Filesystem(), $this->public, 'secret');
    }
}
