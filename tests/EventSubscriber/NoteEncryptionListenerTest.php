<?php

namespace App\Tests\EventSubscriber;

use App\Command\EncryptNotesCommand;
use App\Entity\Note;
use App\Entity\User;
use App\Enum\NoteStatus;
use App\EventSubscriber\NoteEncryptionListener;
use App\Repository\UserRepository;
use App\Service\EncryptionService;
use App\Service\NoteCipher;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\DriverManager;
use Doctrine\ORM\EntityManager;
use Doctrine\ORM\Events;
use Doctrine\ORM\Mapping\UnderscoreNamingStrategy;
use Doctrine\ORM\ORMSetup;
use Doctrine\ORM\Tools\SchemaTool;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use Symfony\Component\Console\Tester\CommandTester;

final class NoteEncryptionListenerTest extends TestCase
{
    private Connection $connection;
    private EntityManager $em;
    private NoteCipher $cipher;
    private User $owner;

    protected function setUp(): void
    {
        if (!in_array('sqlite', \PDO::getAvailableDrivers(), true)) {
            self::markTestSkipped('pdo_sqlite is required.');
        }
        $config = ORMSetup::createAttributeMetadataConfiguration([dirname(__DIR__, 2).'/src/Entity'], true);
        $config->setNamingStrategy(new UnderscoreNamingStrategy(CASE_LOWER, true));
        $config->setLazyGhostObjectEnabled(true);
        $this->connection = DriverManager::getConnection(['driver' => 'pdo_sqlite', 'memory' => true]);
        $this->em = new EntityManager($this->connection, $config);
        $this->cipher = new NoteCipher(new EncryptionService());
        $listener = new NoteEncryptionListener($this->cipher, new NullLogger());
        $this->em->getEventManager()->addEventListener(Events::onFlush, $listener);
        $this->em->getEventManager()->addEventListener(Events::postLoad, new class($listener) {
            public function __construct(private readonly NoteEncryptionListener $listener)
            {
            }

            public function postLoad(object $event): void
            {
                $event->getObject() instanceof Note && $this->listener->open($event->getObject());
            }
        });
        (new SchemaTool($this->em))->createSchema($this->em->getMetadataFactory()->getAllMetadata());
        $this->owner = (new User())->setEmail('lea@example.com')->setPassword('hashed');
        $this->em->persist($this->owner);
        $this->em->flush();
    }

    public function testTheDatabaseNeverHoldsWhatANoteSays(): void
    {
        $id = $this->save('Renew the domain', 'With the company card');

        $row = $this->row($id);
        self::assertStringNotContainsString('domain', $row['title']);
        self::assertStringNotContainsString('card', $row['content']);
        self::assertTrue($this->cipher->isSealed($row['title']));

        $note = $this->reload($id);
        self::assertSame('Renew the domain', $note->getTitle());
        self::assertSame('With the company card', $note->getContent());
    }

    public function testEveryChangeIsSavedEncrypted(): void
    {
        $id = $this->save('Renew the domain', null);
        $before = $this->row($id);

        $note = $this->reload($id);
        $note->setStatus(NoteStatus::DONE);
        $this->em->flush();
        self::assertSame($before['title'], $this->row($id)['title']);

        // Nothing else changes, and there was no text before.
        $note->setContent('Ask Karim');
        $this->em->flush();
        self::assertTrue($this->cipher->isSealed($this->row($id)['content']));
        $note = $this->reload($id);
        self::assertSame(['Renew the domain', 'Ask Karim'], [$note->getTitle(), $note->getContent()]);

        $note->setTitle(str_repeat('é', 255));
        $note->setContent(null);
        $this->em->flush();
        $note = $this->reload($id);
        self::assertSame([str_repeat('é', 255), null], [$note->getTitle(), $note->getContent()]);
    }

    public function testAnOwnerWithoutAKeyGetsOne(): void
    {
        $this->owner->setCredentialEncryptionKey(null);
        $this->em->flush();
        $id = $this->save('First note', null);

        self::assertSame('First note', $this->reload($id)->getTitle());
    }

    public function testANoteThatCannotBeReadIsNotShownEmpty(): void
    {
        $id = $this->save('Renew the domain', 'With the company card');
        $this->connection->executeStatement("UPDATE user SET credential_encryption_key = 'another key'");
        $stored = $this->row($id);

        $note = $this->reload($id);
        self::assertSame($stored['title'], $note->getTitle());
        $note->setStatus(NoteStatus::DONE);
        $this->em->flush();
        self::assertSame($stored['content'], $this->row($id)['content']);
    }

    public function testTheCommandEncryptsFormerNotesOnce(): void
    {
        $id = $this->save('x', 'y');
        $this->connection->update('note', ['title' => 'Former title', 'content' => 'Former text', 'updated_at' => '2026-01-02 03:04:05'], ['id' => $id]);
        self::assertSame('Former title', $this->reload($id)->getTitle());
        $this->connection->insert('credential', ['name' => 'Shop', 'domain' => 'shop.example', 'username' => 'lea', 'password' => 'sealed', 'details' => 'Customer 42', 'user_id' => $this->owner->getId(), 'created_at' => '2026-01-02 03:04:05', 'updated_at' => '2026-01-02 03:04:05']);
        $this->connection->insert('notification', ['title' => 'New note', 'message' => '"Former title"', 'type' => 'info', 'is_read' => 0, 'created_at' => '2026-01-02 03:04:05', 'user_id' => $this->owner->getId(), 'icon' => 'fa-regular fa-note-sticky']);
        $this->em->clear();

        $users = $this->createMock(UserRepository::class);
        $users->method('find')->willReturnCallback(fn ($user) => $this->em->find(User::class, $user));
        $command = new CommandTester(new EncryptNotesCommand($this->connection, $this->em, $users, $this->cipher));

        $command->execute(['--dry-run' => true]);
        self::assertSame('Former title', $this->row($id)['title']);

        $command->execute([]);
        self::assertStringContainsString('1 note(s), 1 note(s) kept with a password, 1 notification(s)', preg_replace('/\s+/', ' ', $command->getDisplay()));
        $row = $this->row($id);
        self::assertTrue($this->cipher->isSealed($row['title']) && $this->cipher->isSealed($row['content']));
        self::assertSame('2026-01-02 03:04:05', $row['updated_at']);
        self::assertSame(['Former title', 'Former text'], [$this->reload($id)->getTitle(), $this->reload($id)->getContent()]);
        $credential = $this->connection->fetchAssociative('SELECT details, updated_at FROM credential');
        self::assertSame('Customer 42', $this->cipher->open($credential['details'], $this->em->find(User::class, $this->owner->getId())));
        self::assertSame('2026-01-02 03:04:05', $credential['updated_at']);
        self::assertNull($this->connection->fetchOne('SELECT message FROM notification'));

        $command->execute([]);
        self::assertSame($row, $this->row($id));
    }

    private function save(string $title, ?string $content): int
    {
        $note = (new Note())->setCreatedBy($this->owner)->setTitle($title)->setContent($content);
        $this->em->persist($note);
        $this->em->flush();

        return $note->getId();
    }

    private function reload(int $id): Note
    {
        $this->em->clear();

        return $this->em->find(Note::class, $id);
    }

    /** @return array<string, mixed> */
    private function row(int $id): array
    {
        return $this->connection->fetchAssociative('SELECT * FROM note WHERE id = ?', [$id]);
    }
}
