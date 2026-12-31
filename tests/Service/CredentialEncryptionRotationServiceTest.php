<?php

namespace App\Tests\Service;

use App\Entity\Credential;
use App\Entity\DraftPassword;
use App\Entity\Note;
use App\Entity\User;
use App\Repository\CredentialRepository;
use App\Repository\DraftPasswordRepository;
use App\Repository\NoteRepository;
use App\Service\CredentialEncryptionRotationService;
use App\Service\EncryptionService;
use App\Service\NoteCipher;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

final class CredentialEncryptionRotationServiceTest extends TestCase
{
    public function testRotateUserRewritesOwnedSecretsWithNewKey(): void
    {
        $user = (new User())
            ->setEmail('owner@example.com')
            ->setPassword('hashed')
            ->setCompany('Acme')
            ->setCredentialEncryptionKey(str_repeat('a', 64));

        $credential = (new Credential())
            ->setName('Github')
            ->setDomain('github.com')
            ->setUsername('owner')
            ->setUser($user);

        $draftPassword = (new DraftPassword())
            ->setUser($user)
            ->setName('draft');

        $encryptionService = new EncryptionService();
        $encryptionService->setKeyFromUserSecret((string) $user->getCredentialEncryptionKey());
        $credential->setPassword($encryptionService->encrypt('top-secret'));
        $draftPassword->setPassword($encryptionService->encrypt('draft-secret'));

        $credentialRepository = $this->createMock(CredentialRepository::class);
        $credentialRepository
            ->method('findBy')
            ->with(['user' => $user])
            ->willReturn([$credential]);

        $draftPasswordRepository = $this->createMock(DraftPasswordRepository::class);
        $draftPasswordRepository
            ->method('findBy')
            ->with(['user' => $user])
            ->willReturn([$draftPassword]);

        $noteCipher = new NoteCipher($encryptionService);
        $credential->setDetails($noteCipher->seal('Customer 42', $user));
        $note = (new Note())->setCreatedBy($user);
        $note->seal($noteCipher->seal('Renew the domain', $user), 'Written before notes were encrypted');
        $noteRepository = $this->createMock(NoteRepository::class);
        $noteRepository->method('findBy')->with(['createdBy' => $user])->willReturn([$note]);

        $entityManager = $this->createMock(EntityManagerInterface::class);
        $entityManager
            ->expects($this->once())
            ->method('flush');

        $service = new CredentialEncryptionRotationService(
            $entityManager,
            $credentialRepository,
            $draftPasswordRepository,
            $encryptionService,
            $noteRepository,
            $noteCipher
        );

        $oldCredentialCiphertext = $credential->getPassword();
        $oldDraftCiphertext = $draftPassword->getPassword();

        $result = $service->rotateUser($user);

        self::assertSame(1, $result['credentials']);
        self::assertSame(1, $result['draftPasswords']);
        self::assertNotSame(str_repeat('a', 64), $user->getCredentialEncryptionKey());
        self::assertNotSame($oldCredentialCiphertext, $credential->getPassword());
        self::assertNotSame($oldDraftCiphertext, $draftPassword->getPassword());

        $encryptionService->setKeyFromUserSecret((string) $user->getCredentialEncryptionKey());
        self::assertSame('top-secret', $encryptionService->decrypt((string) $credential->getPassword()));
        self::assertSame('draft-secret', $encryptionService->decrypt((string) $draftPassword->getPassword()));
        self::assertSame(1, $result['notes']);
        self::assertSame('Customer 42', $noteCipher->open((string) $credential->getDetails(), $user));
        self::assertSame('Renew the domain', $noteCipher->open($note->getSealedTitle(), $user));
        self::assertTrue($noteCipher->isSealed((string) $note->getSealedContent()));
        self::assertSame('Written before notes were encrypted', $noteCipher->open((string) $note->getSealedContent(), $user));
    }

    public function testRotateUserDryRunDoesNotPersistOrRewriteSecrets(): void
    {
        $user = (new User())
            ->setEmail('owner@example.com')
            ->setPassword('hashed')
            ->setCompany('Acme')
            ->setCredentialEncryptionKey(str_repeat('b', 64));

        $credential = (new Credential())
            ->setName('Github')
            ->setDomain('github.com')
            ->setUsername('owner')
            ->setUser($user);

        $encryptionService = new EncryptionService();
        $encryptionService->setKeyFromUserSecret((string) $user->getCredentialEncryptionKey());
        $credential->setPassword($encryptionService->encrypt('top-secret'));

        $credentialRepository = $this->createMock(CredentialRepository::class);
        $credentialRepository
            ->method('findBy')
            ->with(['user' => $user])
            ->willReturn([$credential]);

        $draftPasswordRepository = $this->createMock(DraftPasswordRepository::class);
        $draftPasswordRepository
            ->method('findBy')
            ->with(['user' => $user])
            ->willReturn([]);

        $noteCipher = new NoteCipher($encryptionService);
        $noteRepository = $this->createMock(NoteRepository::class);
        $noteRepository->method('findBy')->willReturn([]);

        $entityManager = $this->createMock(EntityManagerInterface::class);
        $entityManager
            ->expects($this->never())
            ->method('flush');

        $service = new CredentialEncryptionRotationService(
            $entityManager,
            $credentialRepository,
            $draftPasswordRepository,
            $encryptionService,
            $noteRepository,
            $noteCipher
        );

        $originalKey = $user->getCredentialEncryptionKey();
        $originalCiphertext = $credential->getPassword();

        $result = $service->rotateUser($user, true);

        self::assertSame(1, $result['credentials']);
        self::assertSame(0, $result['draftPasswords']);
        self::assertSame($originalKey, $user->getCredentialEncryptionKey());
        self::assertSame($originalCiphertext, $credential->getPassword());
    }
}
