<?php

namespace App\Service;

use App\Entity\User;

/** Encrypts notes with the key of the person who owns them, like their passwords. */
final class NoteCipher
{
    /** Tells an encrypted text from one written before notes were encrypted. */
    private const MARK = 'enc:v1:';

    private EncryptionService $encryption;

    public function __construct(EncryptionService $encryption)
    {
        // The shared service remembers the last key it was given: this one must not change it for the others.
        $this->encryption = clone $encryption;
    }

    public function isSealed(string $stored): bool
    {
        return str_starts_with($stored, self::MARK);
    }

    public function seal(string $text, User $owner): string
    {
        if ($text === '') {
            return '';
        }
        $this->encryption->setKeyFromUserSecret($owner->ensureCredentialEncryptionKey());

        return self::MARK.$this->encryption->encrypt($text);
    }

    /** @throws \RuntimeException when the text cannot be decrypted with the key of this person */
    public function open(string $stored, User $owner): string
    {
        if (!$this->isSealed($stored)) {
            return $stored;
        }
        $this->encryption->setKeyFromUserSecret((string) $owner->getCredentialEncryptionKey());
        $text = $this->encryption->decrypt(substr($stored, strlen(self::MARK)));

        return $text !== '' ? $text : throw new \RuntimeException(sprintf('Unable to decrypt a note of user #%d.', $owner->getId() ?? 0));
    }
}
