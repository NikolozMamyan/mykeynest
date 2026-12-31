<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\DBAL\Types\Type;
use Doctrine\DBAL\Types\Types;
use Doctrine\Migrations\AbstractMigration;

final class Version20261231100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Make room for encrypted note titles. Run app:note:encrypt once the release is live.';
    }

    public function up(Schema $schema): void
    {
        $schema->getTable('note')->modifyColumn('title', ['type' => Type::getType(Types::TEXT), 'length' => null]);
    }

    public function down(Schema $schema): void
    {
        $this->throwIrreversibleMigrationException('Encrypted titles do not fit in the former column.');
    }
}
