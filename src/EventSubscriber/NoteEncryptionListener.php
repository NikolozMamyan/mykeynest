<?php

declare(strict_types=1);

namespace App\EventSubscriber;

use App\Entity\Note;
use App\Entity\User;
use App\Service\NoteCipher;
use Doctrine\Bundle\DoctrineBundle\Attribute\AsDoctrineListener;
use Doctrine\Bundle\DoctrineBundle\Attribute\AsEntityListener;
use Doctrine\ORM\Event\OnFlushEventArgs;
use Doctrine\ORM\Events;
use Psr\Log\LoggerInterface;

/** The title and the text of a note are encrypted on their way to the database, and decrypted on their way back. */
#[AsEntityListener(event: Events::postLoad, method: 'open', entity: Note::class)]
#[AsDoctrineListener(event: Events::onFlush)]
final readonly class NoteEncryptionListener
{
    public function __construct(private NoteCipher $cipher, private LoggerInterface $logger)
    {
    }

    public function open(Note $note): void
    {
        $owner = $note->getCreatedBy();
        try {
            $title = $this->cipher->open($note->getSealedTitle(), $owner);
            $content = $note->getSealedContent() === null ? null : $this->cipher->open($note->getSealedContent(), $owner);
        } catch (\RuntimeException $exception) {
            // Shown as it is stored: a blank note could be saved over the real one.
            $this->logger->error('A note could not be decrypted.', ['note' => $note->getId(), 'exception' => $exception]);
            [$title, $content] = [$note->getSealedTitle(), $note->getSealedContent()];
        }
        $note->open($title, $content);
    }

    public function onFlush(OnFlushEventArgs $event): void
    {
        $em = $event->getObjectManager();
        $unit = $em->getUnitOfWork();
        foreach ([...$unit->getScheduledEntityInsertions(), ...$unit->getScheduledEntityUpdates()] as $note) {
            if (!$note instanceof Note || !$note->isUnsealed()) {
                continue;
            }
            $owner = $note->getCreatedBy();
            $hadKey = (string) $owner->getCredentialEncryptionKey() !== '';
            $note->seal(
                $this->cipher->seal((string) $note->getTitle(), $owner),
                $note->getContent() === null ? null : $this->cipher->seal($note->getContent(), $owner),
            );
            $unit->recomputeSingleEntityChangeSet($em->getClassMetadata(Note::class), $note);
            if (!$hadKey) {
                $unit->recomputeSingleEntityChangeSet($em->getClassMetadata(User::class), $owner);
            }
        }
    }
}
