<?php

namespace App\Command;

use App\Entity\User;
use App\Repository\UserRepository;
use App\Service\NoteCipher;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

/** Written straight to the tables: the dates of notes and passwords must not change. */
#[AsCommand(name: 'app:note:encrypt', description: 'Encrypt the notes written before notes were encrypted. Can be run again safely.')]
final class EncryptNotesCommand extends Command
{
    public function __construct(
        private readonly Connection $connection,
        private readonly EntityManagerInterface $entityManager,
        private readonly UserRepository $users,
        private readonly NoteCipher $cipher,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->addOption('dry-run', null, InputOption::VALUE_NONE, 'Count what would be encrypted without writing to the database.');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $dryRun = (bool) $input->getOption('dry-run');
        $notes = $this->encrypt('note', 'created_by_id', ['title', 'content'], $dryRun);
        $details = $this->encrypt('credential', 'user_id', ['details'], $dryRun);

        // Notifications used to repeat the title of the note.
        $where = "icon = 'fa-regular fa-note-sticky' AND message IS NOT NULL";
        $notifications = $dryRun
            ? (int) $this->connection->fetchOne('SELECT COUNT(*) FROM notification WHERE '.$where)
            : (int) $this->connection->executeStatement('UPDATE notification SET message = NULL WHERE '.$where);

        (new SymfonyStyle($input, $output))->success(sprintf(
            '%s: %d note(s), %d note(s) kept with a password, %d notification(s) cleared.',
            $dryRun ? 'Dry run' : 'Encrypted', $notes, $details, $notifications,
        ));

        return Command::SUCCESS;
    }

    /** @param list<string> $columns */
    private function encrypt(string $table, string $ownerColumn, array $columns, bool $dryRun): int
    {
        $count = 0;
        $rows = $this->connection->fetchAllAssociative(sprintf('SELECT id, %s AS owner, %s FROM %s', $ownerColumn, implode(', ', $columns), $table));
        foreach ($rows as $row) {
            $plain = array_filter(
                array_intersect_key($row, array_flip($columns)),
                fn (?string $text): bool => $text !== null && $text !== '' && !$this->cipher->isSealed($text),
            );
            if ($plain === []) {
                continue;
            }
            ++$count;
            if ($dryRun) {
                continue;
            }

            $owner = $this->users->find($row['owner']);
            \assert($owner instanceof User);
            $sealed = array_map(fn (string $text): string => $this->cipher->seal($text, $owner), $plain);
            // The key may have just been created: it is saved before anything that needs it.
            $this->entityManager->flush();
            // The former text is part of the condition: a note edited meanwhile is already encrypted.
            $this->connection->update($table, $sealed, ['id' => $row['id']] + $plain);
        }

        return $count;
    }
}
