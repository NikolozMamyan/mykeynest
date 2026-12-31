<?php

namespace App\Tests\Controller\Api;

use App\Controller\Api\Extention\ApiSharedController;
use App\Entity\Credential;
use App\Entity\ExtensionClient;
use App\Entity\User;
use App\Repository\CredentialRepository;
use App\Repository\ExtensionClientRepository;
use App\Repository\SharedAccessRepository;
use App\Repository\TeamRepository;
use App\Repository\UserRepository;
use App\Service\CredentialUrlPolicy;
use App\Service\EncryptionService;
use App\Service\SiteIconImage;
use App\Service\SiteIcons;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\Filesystem\Filesystem;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpFoundation\Request;

final class CredentialLaunchControllerTest extends KernelTestCase
{
    /** @dataProvider launchCases */
    public function testLaunchChecksAccountAccessDestinationAndSubmissionMode(int $expectedUser, bool $shared, bool $canRevealPassword, string $url, int $status, ?bool $submitAfterFill): void
    {
        [$controller, $repository] = $this->controller($shared, $canRevealPassword);
        $response = $controller->launch($this->request(['userId' => $expectedUser, 'url' => $url]), 10, $repository);
        self::assertSame($status, $response->getStatusCode(), (string) $response->getContent());
        $data = json_decode((string) $response->getContent(), true);
        self::assertArrayNotHasKey('password', $data);
        if ($status === 200) {
            self::assertSame(10, $data['id']);
            self::assertSame('selected@example.test', $data['username']);
            self::assertSame($submitAfterFill, $data['submitAfterFill']);
            self::assertFalse($data['rememberLoginUrl']);
            self::assertFalse($data['allowSubdomains']);
        }
    }

    public static function launchCases(): array
    {
        return [
            'wrong MYKEYNEST account' => [2, true, false, 'https://accounts.example.net/login', 409, null],
            'revoked access' => [1, false, false, 'https://accounts.example.net/login', 404, null],
            'unrelated host' => [1, true, false, 'https://evil.test/login', 422, null],
            'connection-only share' => [1, true, false, 'https://accounts.example.net/login', 200, true],
            'full-access share' => [1, true, true, 'https://accounts.example.net/login', 200, false],
            'credential domain is not used when a sign-in URL exists' => [1, true, false, 'https://example.com/login', 422, null],
        ];
    }

    public function testAutofillRejectsLookalikeDomainAndAccountSwitch(): void
    {
        [$controller, $repository] = $this->controller(true);
        self::assertSame(403, $controller->autofill($this->request(['domain' => 'example.com.evil.test', 'userId' => 1]), 10, $repository)->getStatusCode());
        self::assertSame(409, $controller->autofill($this->request(['domain' => 'example.com', 'userId' => 2]), 10, $repository)->getStatusCode());
        $response = $controller->autofill($this->request(['domain' => 'accounts.example.net', 'userId' => 1]), 10, $repository);
        self::assertSame(200, $response->getStatusCode());
        $data = json_decode((string) $response->getContent(), true);
        self::assertSame('test-password', $data['password']);
        self::assertSame('selected@example.test', $data['username']);
    }

    public function testExplicitCrossDomainAutofillRequiresPasswordRevealPermission(): void
    {
        [$restrictedController, $restrictedRepository] = $this->controller(true, false);
        $restricted = $restrictedController->autofill(
            $this->request(['domain' => 'another-site.test', 'userId' => 1, 'allowCrossDomain' => true]),
            10,
            $restrictedRepository,
        );
        self::assertSame(403, $restricted->getStatusCode());

        [$fullController, $fullRepository] = $this->controller(true, true);
        self::assertSame(403, $fullController->autofill(
            $this->request(['domain' => 'another-site.test', 'userId' => 1]),
            10,
            $fullRepository,
        )->getStatusCode());
        $full = $fullController->autofill(
            $this->request(['domain' => 'another-site.test', 'userId' => 1, 'allowCrossDomain' => true]),
            10,
            $fullRepository,
        );
        self::assertSame(200, $full->getStatusCode(), (string) $full->getContent());
        self::assertSame('test-password', json_decode((string) $full->getContent(), true)['password']);
    }

    public function testOwnerCanAutomaticallyRememberASanitizedLoginPage(): void
    {
        [$controller, $repository, $credential] = $this->controller(false, true, true);
        $credential->setLoginUrl(null);
        $response = $controller->rememberLoginUrl(
            $this->request(['url' => 'https://login.example.com/sign-in?token=secret#step']),
            10,
            $repository,
        );

        self::assertSame(200, $response->getStatusCode(), (string) $response->getContent());
        self::assertSame(
            'https://login.example.com/sign-in',
            json_decode((string) $response->getContent(), true)['loginUrl'],
        );
    }

    public function testListTellsWhereTheLogoOfASiteIs(): void
    {
        $public = sys_get_temp_dir().'/mykeynest-logos-'.bin2hex(random_bytes(6));
        $path = 'uploads/site-icons/'.substr(hash_hmac('sha256', 'example.com', 'test'), 0, 32).'.png';
        $icons = new SiteIcons(new MockHttpClient(), new ArrayAdapter(), new CredentialUrlPolicy(), new SiteIconImage(), new Filesystem(), $public, 'test');
        [$controller, $repository, $credential] = $this->controller(false, true, true, $icons);
        $repository->method('findCredentialsByUser')->willReturn([$credential]);
        $list = fn (): array => json_decode((string) $controller->apiCredentials(
            $this->request([]),
            $repository,
            self::getContainer()->get(SharedAccessRepository::class),
            self::getContainer()->get(TeamRepository::class),
        )->getContent(), true)['credentials'];

        try {
            self::assertNull($list()[0]['logo']);
            (new Filesystem())->dumpFile($public.'/'.$path, 'logo');
            self::assertSame(['path' => $path, 'plain' => false], $list()[0]['logo']);
        } finally {
            (new Filesystem())->remove($public);
        }
    }

    private function controller(bool $shared, bool $canRevealPassword = false, bool $ownerAccess = false, ?SiteIcons $icons = null): array
    {
        self::ensureKernelShutdown();
        self::bootKernel();
        $container = self::getContainer();
        $em = $this->createMock(EntityManagerInterface::class);
        $container->set(EntityManagerInterface::class, $em);
        if ($icons !== null) {
            $container->set(SiteIcons::class, $icons);
        }
        $user = (new User())->setEmail('viewer@example.test');
        (new \ReflectionProperty(User::class, 'id'))->setValue($user, 1);
        $owner = $ownerAccess
            ? $user->setCredentialEncryptionKey('test-key')
            : (new User())->setEmail('owner@example.test')->setCredentialEncryptionKey('test-key');
        $credential = (new Credential())->setUser($owner)->setDomain('example.com')->setLoginUrl('https://accounts.example.net/login')->setUsername('selected@example.test');
        (new \ReflectionProperty(Credential::class, 'id'))->setValue($credential, 10);
        $encryption = $container->get(EncryptionService::class);
        $encryption->setKeyFromUserSecret('test-key');
        $credential->setPassword($encryption->encrypt('test-password'));

        $users = $this->createMock(UserRepository::class);
        $users->method('findOneBy')->willReturn($user);
        $container->set(UserRepository::class, $users);
        $clients = $this->createMock(ExtensionClientRepository::class);
        $client = (new ExtensionClient())->setUser($user)->setClientId('launch-test')->setClientSecretHash(hash('sha256', 'installation-test'));
        $clients->method('findByUserOrderByLastSeen')->willReturn([$client]);
        $clients->method('findOneByUserAndClientId')->willReturn($client);
        $container->set(ExtensionClientRepository::class, $clients);
        $shares = $this->createMock(SharedAccessRepository::class);
        $shares->method('userHasAccessToCredential')->willReturn($shared);
        $shares->method('userCanRevealPassword')->willReturn($canRevealPassword);
        $container->set(SharedAccessRepository::class, $shares);
        $teams = $this->createMock(TeamRepository::class);
        $teams->method('userHasTeamAccessToCredential')->willReturn(false);
        $container->set(TeamRepository::class, $teams);
        $repository = $this->createMock(CredentialRepository::class);
        $repository->method('find')->willReturn($credential);

        return [$container->get(ApiSharedController::class), $repository, $credential];
    }

    private function request(array $payload): Request
    {
        return Request::create('/extention/api/credentials/10/launch', 'POST', server: [
            'HTTP_AUTHORIZATION' => 'Bearer launch-test-token',
            'HTTP_X_EXTENSION_CLIENT_ID' => 'launch-test',
            'HTTP_X_EXTENSION_INSTALLATION_TOKEN' => 'installation-test',
            'CONTENT_TYPE' => 'application/json',
        ], content: json_encode($payload, JSON_THROW_ON_ERROR));
    }
}
