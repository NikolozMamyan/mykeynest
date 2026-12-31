<?php

namespace App\Service;

use App\Entity\Credential;
use App\Entity\DraftPassword;
use App\Entity\Note;
use App\Entity\User;
use App\Repository\CredentialRepository;
use App\Repository\DraftPasswordRepository;
use App\Repository\NoteRepository;
use Doctrine\ORM\EntityManagerInterface;

final class CredentialEncryptionRotationService
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private CredentialRepository $credentialRepository,
        private DraftPasswordRepository $draftPasswordRepository,
        private EncryptionService $encryptionService,
        private NoteRepository $noteRepository,
        private NoteCipher $noteCipher,
    ) {}

    /**
     * @return array{credentials:int,draftPasswords:int,notes:int,newKey:string}
     */
    public function rotateUser(User $user, bool $dryRun = false): array
    {
        /** @var Credential[] $credentials */
        $credentials = $this->credentialRepository->findBy(['user' => $user]);
        /** @var DraftPassword[] $draftPasswords */
        $draftPasswords = $this->draftPasswordRepository->findBy(['user' => $user]);

        $decryptedCredentials = [];
        foreach ($credentials as $credential) {
            $encryptedPassword = (string) $credential->getPassword();
            $details = $credential->getDetails();
            $decryptedCredentials[] = [
                $credential,
                $this->decryptWithUserKeys($user, $encryptedPassword),
                $details === null ? null : $this->noteCipher->open($details, $user),
            ];
        }

        $decryptedDraftPasswords = [];
        foreach ($draftPasswords as $draftPassword) {
            $encryptedPassword = (string) $draftPassword->getPassword();
            $decryptedDraftPasswords[] = [$draftPassword, $this->decryptWithUserKeys($user, $encryptedPassword)];
        }

        /** @var list<array{Note, string, ?string}> $decryptedNotes */
        $decryptedNotes = [];
        foreach ($this->noteRepository->findBy(['createdBy' => $user]) as $note) {
            $content = $note->getSealedContent();
            $decryptedNotes[] = [
                $note,
                $this->noteCipher->open($note->getSealedTitle(), $user),
                $content === null ? null : $this->noteCipher->open($content, $user),
            ];
        }

        $newKey = bin2hex(random_bytes(32));

        if (!$dryRun) {
            $user->setCredentialEncryptionKey($newKey);
            $this->encryptionService->setKeyFromUserSecret($newKey);

            foreach ($decryptedCredentials as [$credential, $plaintext, $details]) {
                $credential->setPassword($plaintext === '' ? '' : $this->encryptionService->encrypt($plaintext));
                $credential->setDetails($details === null ? null : $this->noteCipher->seal($details, $user));
            }

            foreach ($decryptedDraftPasswords as [$draftPassword, $plaintext]) {
                $draftPassword->setPassword($plaintext === '' ? '' : $this->encryptionService->encrypt($plaintext));
            }

            foreach ($decryptedNotes as [$note, $title, $content]) {
                $note->seal($this->noteCipher->seal($title, $user), $content === null ? null : $this->noteCipher->seal($content, $user));
            }

            $this->entityManager->flush();
        }

        return [
            'credentials' => count($decryptedCredentials),
            'draftPasswords' => count($decryptedDraftPasswords),
            'notes' => count($decryptedNotes),
            'newKey' => $newKey,
        ];
    }

    private function decryptWithUserKeys(User $user, string $encrypted): string
    {
        if ($encrypted === '') {
            return '';
        }

        $primaryKey = $user->getCredentialEncryptionKey();
        if (is_string($primaryKey) && $primaryKey !== '') {
            $this->encryptionService->setKeyFromUserSecret($primaryKey);
            $plaintext = $this->encryptionService->decrypt($encrypted);
            if ($plaintext !== '') {
                return $plaintext;
            }
        }

        $legacyKey = $user->getApiExtensionToken();
        if (is_string($legacyKey) && $legacyKey !== '' && $legacyKey !== $primaryKey) {
            $this->encryptionService->setKeyFromUserSecret($legacyKey);
            $plaintext = $this->encryptionService->decrypt($encrypted);
            if ($plaintext !== '') {
                return $plaintext;
            }
        }

        throw new \RuntimeException(sprintf(
            'Unable to decrypt encrypted secret for user #%d.',
            $user->getId() ?? 0
        ));
    }
}
