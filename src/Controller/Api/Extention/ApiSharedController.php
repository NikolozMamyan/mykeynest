<?php

namespace App\Controller\Api\Extention;

use App\Entity\Credential;
use App\Entity\ExtensionClient;
use App\Entity\User;
use App\Repository\CredentialRepository;
use App\Repository\SharedAccessRepository;
use App\Repository\TeamRepository;
use App\Repository\UserRepository;
use App\Service\EncryptionService;
use App\Service\CredentialAccessPolicy;
use App\Service\CredentialManager;
use App\Service\CredentialUrlPolicy;
use App\Service\ExtensionClientManager;
use App\Service\SiteIcons;
use App\Service\SubscriptionPlanService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;

final class ApiSharedController extends AbstractController
{
    public function __construct(
        private EncryptionService $encryptionService,
        private UserRepository $userRepository,
        private RateLimiterFactory $extensionApiLimiter,
        private ExtensionClientManager $extensionClientManager,
        private CredentialAccessPolicy $credentialAccessPolicy,
        private CredentialManager $credentialManager,
        private SubscriptionPlanService $subscriptionPlans,
        private CredentialUrlPolicy $credentialUrls,
        private SiteIcons $siteIcons,
    ) {
    }

    private function cors(JsonResponse $response): JsonResponse
    {
        $origin = $_ENV['EXTENSION_ORIGIN'] ?? '';

        if ($origin !== '') {
            $response->headers->set('Access-Control-Allow-Origin', $origin);
            $response->headers->set('Vary', 'Origin');
        }

        $response->headers->set('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Extension-Client-Id, X-Extension-Installation-Token, X-Extension-Version, X-Extension-Manifest-Version, X-Device-Label, X-Browser-Name, X-Browser-Version, X-OS-Name, X-OS-Version, X-Extension-Origin');
        $response->headers->set('Access-Control-Expose-Headers', 'X-Extension-Installation-Token');
        $response->headers->set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        $response->headers->set('Access-Control-Max-Age', '600');

        return $response;
    }

    private function preflight(Request $request): ?JsonResponse
    {
        if ($request->getMethod() === Request::METHOD_OPTIONS) {
            return $this->cors(new JsonResponse(null, Response::HTTP_NO_CONTENT));
        }

        return null;
    }

    private function unauthorized(string $message = 'Unauthorized'): JsonResponse
    {
        return $this->cors($this->json(['error' => $message], Response::HTTP_UNAUTHORIZED));
    }

    private function badRequest(string $message): JsonResponse
    {
        return $this->cors($this->json(['error' => $message], Response::HTTP_BAD_REQUEST));
    }

    private function forbidden(string $message): JsonResponse
    {
        return $this->cors($this->json(['error' => $message], Response::HTTP_FORBIDDEN));
    }

    private function serviceUnavailable(string $message): JsonResponse
    {
        return $this->cors($this->json([
            'error' => 'Validation temporairement indisponible',
            'message' => $message,
        ], Response::HTTP_SERVICE_UNAVAILABLE));
    }

    private function withInstallationToken(JsonResponse $response, ?string $installationToken): JsonResponse
    {
        if ($installationToken) {
            $response->headers->set('X-Extension-Installation-Token', $installationToken);
        }

        return $this->cors($response);
    }

    private function rateLimit(Request $request, string $tokenKey): ?JsonResponse
    {
        $ip = (string) ($request->getClientIp() ?? 'unknown');
        $limiter = $this->extensionApiLimiter->create($tokenKey . '|' . $ip);
        $limit = $limiter->consume(1);

        if (!$limit->isAccepted()) {
            $response = $this->json(['error' => 'Too many requests'], Response::HTTP_TOO_MANY_REQUESTS);

            $retryAfter = $limit->getRetryAfter();
            if ($retryAfter instanceof \DateTimeInterface) {
                $seconds = max(1, $retryAfter->getTimestamp() - time());
                $response->headers->set('Retry-After', (string) $seconds);
            }

            return $this->cors($response);
        }

        return null;
    }

    private function getBearerToken(Request $request): ?string
    {
        $authHeader = $request->headers->get('Authorization');

        if (!$authHeader || !preg_match('/Bearer\s+(\S+)/', $authHeader, $matches)) {
            return null;
        }

        return $matches[1] ?? null;
    }

    private function migrateLegacyClientIfNeeded(ExtensionClient $client, Request $request): ?string
    {
        if ($client->getClientSecretHash()) {
            return null;
        }

        $issuedInstallationToken = $this->extensionClientManager->rotateInstallationToken($client);
        $client->setDeviceLabel($this->cleanNullable($request->headers->get('X-Device-Label')));
        $client->setBrowserName($this->cleanNullable($request->headers->get('X-Browser-Name')));
        $client->setBrowserVersion($this->cleanNullable($request->headers->get('X-Browser-Version')));
        $client->setOsName($this->cleanNullable($request->headers->get('X-OS-Name')));
        $client->setOsVersion($this->cleanNullable($request->headers->get('X-OS-Version')));
        $client->setExtensionVersion($this->cleanNullable($request->headers->get('X-Extension-Version')));
        $client->setManifestVersion($this->cleanNullable($request->headers->get('X-Extension-Manifest-Version')));
        $client->setOriginType($this->cleanNullable($request->headers->get('X-Extension-Origin')));
        $client->setLastIpAddress($request->getClientIp());
        $client->setLastUserAgent($request->headers->get('User-Agent'));
        $client->touch();

        return $issuedInstallationToken;
    }

    private function cleanNullable(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $value = trim($value);

        return $value === '' ? null : mb_substr($value, 0, 1000);
    }

    private function normalizeDomain(string $domain): string
    {
        $domain = preg_replace('#^https?://#', '', $domain);
        $domain = preg_replace('#^www\.#', '', $domain);
        $domain = explode('/', $domain, 2)[0];

        return strtolower(trim($domain, " \t\n\r\0\x0B."));
    }

    /** @return array{path: string, plain: bool}|null the picture the website shows for this account */
    private function logo(Credential $credential): ?array
    {
        $host = $this->siteIcons->host($credential->getDomain());

        return $host === null ? null : $this->siteIcons->known($host);
    }

    private function credentialMatchesDomain(Credential $credential, string $domain): bool
    {
        $credentialDomain = $this->normalizeDomain((string) $credential->getDomain());

        return $credentialDomain === $domain
            || str_ends_with($domain, '.' . $credentialDomain)
            || str_ends_with($credentialDomain, '.' . $domain)
            || ($domain !== '' && $this->credentialUrls->hostname($credential->getLoginUrl()) === $domain);
    }

    /**
     * @return array{user: User, client: ExtensionClient, issuedInstallationToken: ?string}|array{rate_limited: JsonResponse}|array{response: JsonResponse}|null
     */
    private function authenticate(Request $request): ?array
    {
        $token = $this->getBearerToken($request);

        if (!$token) {
            return null;
        }

        if ($rl = $this->rateLimit($request, $token)) {
            return ['rate_limited' => $rl];
        }

        $user = $this->userRepository->findOneBy(['apiExtensionToken' => $token]);

        if (!$user instanceof User) {
            return null;
        }

        try {
            $clientId = trim((string) $request->headers->get('X-Extension-Client-Id', ''));

            if ($clientId === '') {
                throw new \RuntimeException('Header requis manquant : X-Extension-Client-Id');
            }

            $existingClient = null;
            foreach ($user->getExtensionClients() as $client) {
                if ($client->getClientId() === $clientId) {
                    $existingClient = $client;
                    break;
                }
            }

            $issuedInstallationToken = null;

            if ($existingClient instanceof ExtensionClient && !$existingClient->getClientSecretHash()) {
                $this->extensionClientManager->assertAllowed($existingClient);
                $issuedInstallationToken = $this->migrateLegacyClientIfNeeded($existingClient, $request);
                $client = $existingClient;
            } else {
                $resolved = $this->extensionClientManager->resolveFromRequest($user, $request);

                if ($resolved['status'] === 'delivery_failed') {
                    return [
                        'response' => $this->serviceUnavailable($resolved['message']),
                    ];
                }

                if ($resolved['status'] === 'approval_required') {
                    $payload = [
                        'status' => 'email_verification_required',
                        'message' => $resolved['message'],
                        'delivery' => $resolved['delivery'],
                        'challenge' => [
                            'publicId' => $resolved['challenge']->getPublicId(),
                            'expiresAt' => $resolved['challenge']->getExpiresAt()?->format(DATE_ATOM),
                        ],
                    ];

                    if (isset($resolved['developmentApproveUrl'])) {
                        $payload['developmentApproveUrl'] = $resolved['developmentApproveUrl'];
                    }

                    return [
                        'response' => $this->cors($this->json($payload, Response::HTTP_ACCEPTED)),
                    ];
                }

                $client = $resolved['client'];
                $issuedInstallationToken = $resolved['installationToken'];
                $this->extensionClientManager->assertAllowed($client);
            }
        } catch (\RuntimeException $e) {
            return ['response' => $this->forbidden($e->getMessage())];
        }

        return [
            'user' => $user,
            'client' => $client,
            'issuedInstallationToken' => $issuedInstallationToken,
        ];
    }

    #[Route('/extention/api/search', name: 'api_credential_search', methods: ['POST', 'OPTIONS'])]
    public function apiSearch(Request $request, CredentialRepository $credentialRepository, SharedAccessRepository $sharedAccessRepository, TeamRepository $teamRepository): JsonResponse
    {
        if ($pf = $this->preflight($request)) {
            return $pf;
        }

        $auth = $this->authenticate($request);
        if (!$auth) {
            return $this->unauthorized('Token manquant ou invalide');
        }
        if (isset($auth['rate_limited'])) {
            return $auth['rate_limited'];
        }
        if (isset($auth['response'])) {
            return $auth['response'];
        }

        $payload = json_decode($request->getContent(), true);
        $domain = $payload['domain'] ?? null;
        if (!is_string($domain) || trim($domain) === '') {
            return $this->badRequest('Domaine non spécifié');
        }

        $domain = $this->normalizeDomain($domain);

        $user = $auth['user'];
        $credentialsById = [];

        foreach ($credentialRepository->findByDomainAndUser($domain, $user) as $credential) {
            $credentialsById[$credential->getId()] = $credential;
        }

        foreach ($sharedAccessRepository->findSharedWith($user) as $sharedAccess) {
            $credential = $sharedAccess->getCredential();
            if ($credential instanceof Credential && $this->credentialMatchesDomain($credential, $domain)) {
                $credentialsById[$credential->getId()] = $credential;
            }
        }

        foreach ($teamRepository->findTeamWithCredentialsByUser($user) as $team) {
            foreach ($team->getCredentials() as $credential) {
                if ($this->credentialMatchesDomain($credential, $domain)) {
                    $credentialsById[$credential->getId()] = $credential;
                }
            }
        }

        $credentials = array_values($credentialsById);
        $result = array_map(
            fn(Credential $credential) => [
                'id' => $credential->getId(),
                'domain' => $credential->getDomain(),
                'username' => $credential->getUsername(),
                'name' => $credential->getName(),
                'canRevealPassword' => $this->credentialAccessPolicy->canRevealPassword($user, $credential),
                'canEdit' => $this->credentialAccessPolicy->canEdit($user, $credential),
            ],
            $credentials
        );

        return $this->withInstallationToken($this->json(['credentials' => $result]), $auth['issuedInstallationToken']);
    }

    #[Route('/extention/api/credentials/list', name: 'api_credential_list', methods: ['GET', 'OPTIONS'])]
    public function apiCredentials(Request $request, CredentialRepository $credentialRepository, SharedAccessRepository $sharedAccessRepo, TeamRepository $teamRepo): JsonResponse
    {
        if ($pf = $this->preflight($request)) {
            return $pf;
        }

        $auth = $this->authenticate($request);
        if (!$auth) {
            return $this->unauthorized('Token manquant ou invalide');
        }
        if (isset($auth['rate_limited'])) {
            return $auth['rate_limited'];
        }
        if (isset($auth['response'])) {
            return $auth['response'];
        }

        $user = $auth['user'];
        $credentials = $credentialRepository->findCredentialsByUser($user);
        $sharedAccess = $sharedAccessRepo->findSharedWith($user);
        $teams = $teamRepo->findTeamWithCredentialsByUser($user);

        $userPayload = static fn(User $u) => ['id' => $u->getId(), 'email' => $u->getEmail()];
        $credentialPayload = fn(Credential $credential) => [
            'id' => $credential->getId(),
            'domain' => $credential->getDomain(),
            'loginUrl' => $credential->getLoginUrl(),
            'username' => $credential->getUsername(),
            'name' => $credential->getName(),
            'createdAt' => $credential->getCreatedAt()?->format(DATE_ATOM),
            'updatedAt' => $credential->getUpdatedAt()?->format(DATE_ATOM),
            'logo' => $this->logo($credential),
            'canRevealPassword' => $this->credentialAccessPolicy->canRevealPassword($user, $credential),
            'canEdit' => $this->credentialAccessPolicy->canEdit($user, $credential),
        ];

        $resultCredentials = array_map(static fn(Credential $credential) => $credentialPayload($credential), $credentials);
        $resultSharedAccess = array_map(
            static function ($sharedAccess) use ($userPayload, $credentialPayload) {
                return [
                    'id' => $sharedAccess->getId(),
                    'createdAt' => $sharedAccess->getCreatedAt()?->format(DATE_ATOM),
                    'owner' => $userPayload($sharedAccess->getOwner()),
                    'guest' => $userPayload($sharedAccess->getGuest()),
                    'credential' => $credentialPayload($sharedAccess->getCredential()),
                ];
            },
            $sharedAccess
        );

        $resultTeamSharedAccess = array_map(
            static function ($team) use ($userPayload, $credentialPayload) {
                $members = [];
                foreach ($team->getMembers() as $teamMember) {
                    $members[] = $userPayload($teamMember->getUser());
                }

                $teamCredentials = [];
                foreach ($team->getCredentials() as $credential) {
                    $teamCredentials[] = $credentialPayload($credential);
                }

                return [
                    'team' => [
                        'id' => $team->getId(),
                        'name' => $team->getName(),
                        'createdAt' => $team->getCreatedAt()?->format(DATE_ATOM),
                        'owner' => $userPayload($team->getOwner()),
                        'members' => $members,
                    ],
                    'credentials' => $teamCredentials,
                ];
            },
            $teams
        );

        return $this->withInstallationToken($this->json([
            'userId' => $user->getId(),
            'credentials' => $resultCredentials,
            'sharedAccess' => $resultSharedAccess,
            'teamSharedAccess' => $resultTeamSharedAccess,
        ]), $auth['issuedInstallationToken']);
    }

    #[Route('/extention/api/credentials/{id}/reveal', name: 'api_credential_reveal', methods: ['POST', 'OPTIONS'])]
    public function reveal(Request $request, int $id, CredentialRepository $credentialRepository): JsonResponse
    {
        if ($pf = $this->preflight($request)) {
            return $pf;
        }

        $auth = $this->authenticate($request);
        if (!$auth) {
            return $this->unauthorized('Token manquant ou invalide');
        }
        if (isset($auth['rate_limited'])) {
            return $auth['rate_limited'];
        }
        if (isset($auth['response'])) {
            return $auth['response'];
        }

        return $this->credentialSecretResponse($id, $credentialRepository, $auth, true);
    }

    #[Route('/extention/api/credentials/{id}/launch', name: 'api_credential_launch', methods: ['POST', 'OPTIONS'])]
    public function launch(Request $request, int $id, CredentialRepository $credentialRepository): JsonResponse
    {
        if ($pf = $this->preflight($request)) {
            return $pf;
        }

        $auth = $this->authenticate($request);
        if (!$auth) {
            return $this->unauthorized();
        }
        if (isset($auth['rate_limited'])) {
            return $auth['rate_limited'];
        }
        if (isset($auth['response'])) {
            return $auth['response'];
        }

        $payload = json_decode($request->getContent(), true);
        if (!is_array($payload) || !is_int($payload['userId'] ?? null) || $payload['userId'] !== $auth['user']->getId()) {
            return $this->withInstallationToken($this->json(['code' => 'extension_account_mismatch'], Response::HTTP_CONFLICT), $auth['issuedInstallationToken']);
        }

        $credential = $credentialRepository->find($id);
        if (!$credential instanceof Credential || !$this->credentialAccessPolicy->canAccess($auth['user'], $credential)) {
            return $this->withInstallationToken($this->json(['code' => 'credential_access_denied'], Response::HTTP_NOT_FOUND), $auth['issuedInstallationToken']);
        }

        $url = $this->credentialUrls->normalize(is_string($payload['url'] ?? null) ? $payload['url'] : null);
        if ($url === null || !$this->credentialUrls->allows($credential, $url)) {
            return $this->withInstallationToken($this->json(['code' => 'credential_domain_mismatch'], Response::HTTP_UNPROCESSABLE_ENTITY), $auth['issuedInstallationToken']);
        }

        return $this->withInstallationToken($this->json([
            'id' => $credential->getId(),
            'username' => $credential->getUsername(),
            'url' => $url,
            'userId' => $auth['user']->getId(),
            'submitAfterFill' => !$this->credentialAccessPolicy->canRevealPassword($auth['user'], $credential),
            'rememberLoginUrl' => $this->credentialAccessPolicy->canEdit($auth['user'], $credential),
            'allowSubdomains' => $credential->getLoginUrl() === null,
        ]), $auth['issuedInstallationToken']);
    }

    #[Route('/extention/api/credentials/{id}/autofill', name: 'api_credential_autofill', methods: ['POST', 'OPTIONS'])]
    public function autofill(Request $request, int $id, CredentialRepository $credentialRepository): JsonResponse
    {
        if ($pf = $this->preflight($request)) {
            return $pf;
        }

        $auth = $this->authenticate($request);
        if (!$auth) {
            return $this->unauthorized('Token manquant ou invalide');
        }
        if (isset($auth['rate_limited'])) {
            return $auth['rate_limited'];
        }
        if (isset($auth['response'])) {
            return $auth['response'];
        }

        try {
            $payload = json_decode($request->getContent(), true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return $this->badRequest('Corps JSON invalide');
        }

        if (!is_array($payload)) {
            return $this->badRequest('Corps JSON invalide');
        }
        if (isset($payload['userId']) && $payload['userId'] !== $auth['user']->getId()) {
            return $this->withInstallationToken($this->json(['code' => 'extension_account_mismatch'], Response::HTTP_CONFLICT), $auth['issuedInstallationToken']);
        }

        $domain = isset($payload['domain']) && is_string($payload['domain'])
            ? $this->normalizeDomain($payload['domain'])
            : '';
        if ($domain === '') {
            return $this->badRequest('Domaine manquant ou invalide');
        }

        $allowCrossDomain = ($payload['allowCrossDomain'] ?? false) === true;

        return $this->credentialSecretResponse($id, $credentialRepository, $auth, false, $domain, $allowCrossDomain);
    }

    #[Route('/extention/api/credentials/{id}/login-url', name: 'api_credential_login_url', methods: ['POST', 'OPTIONS'])]
    public function rememberLoginUrl(Request $request, int $id, CredentialRepository $credentialRepository): JsonResponse
    {
        if ($pf = $this->preflight($request)) {
            return $pf;
        }

        $auth = $this->authenticate($request);
        if (!$auth) {
            return $this->unauthorized();
        }
        if (isset($auth['rate_limited'])) {
            return $auth['rate_limited'];
        }
        if (isset($auth['response'])) {
            return $auth['response'];
        }

        $credential = $credentialRepository->find($id);
        if (!$credential instanceof Credential || !$this->credentialAccessPolicy->canEdit($auth['user'], $credential)) {
            return $this->withInstallationToken($this->json(['code' => 'credential_access_denied'], Response::HTTP_NOT_FOUND), $auth['issuedInstallationToken']);
        }
        if ($credential->getLoginUrl() !== null) {
            return $this->withInstallationToken($this->json(['success' => true, 'loginUrl' => $credential->getLoginUrl()]), $auth['issuedInstallationToken']);
        }

        try {
            $payload = json_decode($request->getContent(), true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return $this->badRequest('Corps JSON invalide');
        }

        $url = $this->credentialUrls->loginPage(is_array($payload) && is_string($payload['url'] ?? null) ? $payload['url'] : null);
        if ($url === null || !$this->credentialUrls->allows($credential, $url)) {
            return $this->withInstallationToken($this->json(['code' => 'credential_domain_mismatch'], Response::HTTP_UNPROCESSABLE_ENTITY), $auth['issuedInstallationToken']);
        }

        $this->credentialManager->updateLoginUrl($credential, $url);

        return $this->withInstallationToken($this->json(['success' => true, 'loginUrl' => $url]), $auth['issuedInstallationToken']);
    }

    #[Route('/extention/api/credentials/{id}/update', name: 'api_credential_update', methods: ['POST', 'OPTIONS'])]
    public function updateCredential(Request $request, int $id, CredentialRepository $credentialRepository): JsonResponse
    {
        if ($pf = $this->preflight($request)) {
            return $pf;
        }

        $auth = $this->authenticate($request);
        if (!$auth) {
            return $this->unauthorized('Token manquant ou invalide');
        }
        if (isset($auth['rate_limited'])) {
            return $auth['rate_limited'];
        }
        if (isset($auth['response'])) {
            return $auth['response'];
        }

        $credential = $credentialRepository->find($id);
        if (!$credential instanceof Credential) {
            return $this->withInstallationToken($this->json(['error' => 'Not found'], Response::HTTP_NOT_FOUND), $auth['issuedInstallationToken']);
        }

        if (!$this->credentialAccessPolicy->canEdit($auth['user'], $credential)) {
            return $this->withInstallationToken($this->json([
                'error' => 'Seul le proprietaire peut modifier cet identifiant.',
                'code' => 'credential_edit_forbidden',
            ], Response::HTTP_FORBIDDEN), $auth['issuedInstallationToken']);
        }

        try {
            $payload = json_decode($request->getContent(), true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return $this->badRequest('Corps JSON invalide');
        }

        $username = isset($payload['username']) && is_string($payload['username'])
            ? trim($payload['username'])
            : '';
        $password = isset($payload['password']) && is_string($payload['password'])
            ? $payload['password']
            : '';

        if ($username === '' || mb_strlen($username) > 255) {
            return $this->badRequest('Nom d\'utilisateur manquant ou invalide');
        }
        if ($password === '') {
            return $this->badRequest('Mot de passe manquant ou invalide');
        }

        $originalEncryptedPassword = (string) $credential->getPassword();
        $currentPassword = $this->credentialManager->decryptPassword($credential);
        if ($currentPassword === '') {
            return $this->withInstallationToken($this->json(['error' => 'Unable to decrypt credential'], Response::HTTP_CONFLICT), $auth['issuedInstallationToken']);
        }

        $credential->setUsername($username);
        $credential->setPassword($password);
        $this->credentialManager->update($credential, $currentPassword, $originalEncryptedPassword);

        return $this->withInstallationToken($this->json([
            'success' => true,
            'credential' => [
                'id' => $credential->getId(),
                'name' => $credential->getName(),
                'domain' => $credential->getDomain(),
                'username' => $credential->getUsername(),
                'createdAt' => $credential->getCreatedAt()?->format(DATE_ATOM),
                'updatedAt' => $credential->getUpdatedAt()?->format(DATE_ATOM),
                'canRevealPassword' => true,
                'canEdit' => true,
            ],
        ]), $auth['issuedInstallationToken']);
    }

    #[Route('/extention/api/credentials/{id}/delete', name: 'api_credential_delete', methods: ['POST', 'OPTIONS'])]
    public function deleteCredential(
        Request $request,
        int $id,
        CredentialRepository $credentialRepository,
        EntityManagerInterface $entityManager,
    ): JsonResponse {
        if ($pf = $this->preflight($request)) {
            return $pf;
        }

        $auth = $this->authenticate($request);
        if (!$auth) {
            return $this->unauthorized('Token manquant ou invalide');
        }
        if (isset($auth['rate_limited'])) {
            return $auth['rate_limited'];
        }
        if (isset($auth['response'])) {
            return $auth['response'];
        }

        $credential = $credentialRepository->find($id);
        if (!$credential instanceof Credential) {
            return $this->withInstallationToken(
                $this->json(['error' => 'Not found'], Response::HTTP_NOT_FOUND),
                $auth['issuedInstallationToken'],
            );
        }

        if (!$this->credentialAccessPolicy->canEdit($auth['user'], $credential)) {
            return $this->withInstallationToken($this->json([
                'error' => 'Seul le proprietaire peut supprimer cet identifiant.',
                'code' => 'credential_delete_forbidden',
            ], Response::HTTP_FORBIDDEN), $auth['issuedInstallationToken']);
        }

        $owner = $credential->getUser();
        $wasPinned = $credential->getPinPosition() !== null;
        $this->credentialManager->delete($credential);

        if ($wasPinned && $owner instanceof User) {
            $credentialRepository->compactPinPositionsForUser($owner);
            $entityManager->flush();
        }

        return $this->withInstallationToken($this->json([
            'success' => true,
            'deletedId' => $id,
        ]), $auth['issuedInstallationToken']);
    }

    #[Route('/extention/api/credentials/create', name: 'api_credential_create', methods: ['POST', 'OPTIONS'])]
    public function createCredential(Request $request, CredentialRepository $credentialRepository, EntityManagerInterface $entityManager): JsonResponse
    {
        if ($pf = $this->preflight($request)) {
            return $pf;
        }

        $auth = $this->authenticate($request);
        if (!$auth) {
            return $this->unauthorized('Token manquant ou invalide');
        }
        if (isset($auth['rate_limited'])) {
            return $auth['rate_limited'];
        }
        if (isset($auth['response'])) {
            return $auth['response'];
        }

        try {
            $payload = json_decode($request->getContent(), true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return $this->badRequest('Corps JSON invalide');
        }

        $domain = $payload['domain'] ?? null;
        $username = $payload['username'] ?? null;
        $password = $payload['password'] ?? null;
        $name = $payload['name'] ?? null;

        if (!is_string($domain) || trim($domain) === '') {
            return $this->badRequest('Domaine manquant ou invalide');
        }
        if (!is_string($username) || trim($username) === '') {
            return $this->badRequest('Nom d\'utilisateur manquant ou invalide');
        }
        if (!is_string($password) || trim($password) === '') {
            return $this->badRequest('Mot de passe manquant ou invalide');
        }

        $domain = preg_replace('#^https?://#', '', $domain);
        $domain = preg_replace('#^www\.#', '', $domain);
        $domain = strtolower(trim($domain));

        if (!$name || !is_string($name) || trim($name) === '') {
            $name = $domain . ' - ' . $username;
        }

        $existingCredential = $credentialRepository->findOneBy([
            'user' => $auth['user'],
            'domain' => $domain,
            'username' => $username,
        ]);

        if ($existingCredential instanceof Credential) {
            return $this->withInstallationToken($this->json([
                'error' => 'Un credential existe déjà pour ce domaine et cet utilisateur',
                'credentialId' => $existingCredential->getId(),
            ], Response::HTTP_CONFLICT), $auth['issuedInstallationToken']);
        }

        $credentialLimit = $this->subscriptionPlans->getLimit(
            $auth['user'],
            SubscriptionPlanService::LIMIT_CREDENTIALS,
        );
        $credentialCount = $credentialRepository->count(['user' => $auth['user']]);
        if ($credentialLimit !== null && $credentialCount >= $credentialLimit) {
            return $this->withInstallationToken($this->json([
                'error' => sprintf('Limite de %d identifiants atteinte avec votre plan', $credentialLimit),
                'code' => 'credential_limit_reached',
            ], Response::HTTP_CONFLICT), $auth['issuedInstallationToken']);
        }

        $this->encryptionService->setKeyFromUserSecret($auth['user']->ensureCredentialEncryptionKey());
        $encryptedPassword = $this->encryptionService->encrypt($password);

        $credential = new Credential();
        $credential->setName($name);
        $credential->setDomain($domain);
        $credential->setUsername($username);
        $credential->setPassword($encryptedPassword);
        $credential->setUser($auth['user']);

        $entityManager->persist($credential);
        $entityManager->flush();

        return $this->withInstallationToken($this->json([
            'success' => true,
            'credential' => [
                'id' => $credential->getId(),
                'name' => $credential->getName(),
                'domain' => $credential->getDomain(),
                'username' => $credential->getUsername(),
                'createdAt' => $credential->getCreatedAt()?->format(DATE_ATOM),
            ],
        ], Response::HTTP_CREATED), $auth['issuedInstallationToken']);
    }

    /**
     * @param array{user: User, client: ExtensionClient, issuedInstallationToken: ?string} $auth
     */
    private function credentialSecretResponse(
        int $id,
        CredentialRepository $credentialRepository,
        array $auth,
        bool $requireRevealPermission,
        ?string $autofillDomain = null,
        bool $allowCrossDomain = false,
    ): JsonResponse {
        $credential = $credentialRepository->find($id);
        if (!$credential instanceof Credential) {
            return $this->withInstallationToken($this->json(['error' => 'Not found'], Response::HTTP_NOT_FOUND), $auth['issuedInstallationToken']);
        }

        $user = $auth['user'];
        if (!$this->credentialAccessPolicy->canAccess($user, $credential)) {
            return $this->withInstallationToken($this->json(['error' => 'Not found'], Response::HTTP_NOT_FOUND), $auth['issuedInstallationToken']);
        }

        if (
            $autofillDomain !== null
            && !$this->credentialMatchesDomain($credential, $autofillDomain)
            && (!$allowCrossDomain || !$this->credentialAccessPolicy->canRevealPassword($user, $credential))
        ) {
            return $this->withInstallationToken($this->json([
                'error' => 'Cet identifiant ne correspond pas au site actuellement ouvert.',
                'code' => 'credential_domain_mismatch',
            ], Response::HTTP_FORBIDDEN), $auth['issuedInstallationToken']);
        }

        if ($requireRevealPermission && !$this->credentialAccessPolicy->canRevealPassword($user, $credential)) {
            return $this->withInstallationToken($this->json([
                'error' => 'Vous n\'avez pas l\'autorisation d\'afficher ce mot de passe.',
                'code' => 'password_reveal_forbidden',
            ], Response::HTTP_FORBIDDEN), $auth['issuedInstallationToken']);
        }

        $owner = $credential->getUser();
        if (!$owner instanceof User) {
            return $this->withInstallationToken($this->json(['error' => 'Owner key missing'], Response::HTTP_CONFLICT), $auth['issuedInstallationToken']);
        }

        $password = $this->credentialManager->decryptPassword($credential);
        if ($password === '') {
            return $this->withInstallationToken($this->json(['error' => 'Unable to decrypt credential'], Response::HTTP_CONFLICT), $auth['issuedInstallationToken']);
        }

        return $this->withInstallationToken($this->json([
            'id' => $credential->getId(),
            'username' => $credential->getUsername(),
            'password' => $password,
        ]), $auth['issuedInstallationToken']);
    }
}
