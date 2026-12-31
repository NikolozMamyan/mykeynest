<?php

// src/Repository/CredentialRepository.php

namespace App\Repository;

use App\Entity\Credential;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<Credential>
 */
class CredentialRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Credential::class);
    }

    /**
     * @return Credential[] Returns an array of Credential objects
     */
    public function findByUser(User $user, ?int $limit = null): array
    {
        return $this->createQueryBuilder('c')
            ->addSelect('CASE WHEN c.pinPosition IS NULL THEN 1 ELSE 0 END AS HIDDEN pin_sort')
            ->andWhere('c.user = :user')
            ->setParameter('user', $user)
            ->orderBy('pin_sort', 'ASC')
            ->addOrderBy('c.pinPosition', 'ASC')
            ->addOrderBy('c.createdAt', 'DESC')
            ->addOrderBy('c.id', 'DESC')
            ->setMaxResults($limit)
            ->getQuery()
            ->getResult();
    }

    public function findCredentialsByUser(User $user): array
{
    return $this->createQueryBuilder('c')
        ->where('c.user = :user')
        ->setParameter('user', $user)
        ->orderBy('c.createdAt', 'DESC')
        ->getQuery()
        ->getResult();
}
    /**
     * @return Credential[] Returns an array of Credential objects
     */
    public function findByDomainAndUser(string $domain, User $user): array
    {
        return $this->createQueryBuilder('c')
            ->andWhere('c.user = :user')
            ->andWhere('c.domain = :domain OR c.domain LIKE :subdomain')
            ->setParameter('user', $user)
            ->setParameter('domain', $domain)
            ->setParameter('subdomain', '%.'.$domain)
            ->getQuery()
            ->getResult();
    }

    /** @return list<array{domain: string, username: string}> */
    public function findIdentityPairsByUser(User $user): array
    {
        return $this->createQueryBuilder('c')
            ->select('c.domain AS domain', 'c.username AS username')
            ->andWhere('c.user = :user')
            ->setParameter('user', $user)
            ->getQuery()
            ->getArrayResult();
    }

public function countByUser($user): int
{
    return $this->createQueryBuilder('c')
        ->select('COUNT(c.id)')
        ->where('c.user = :user')
        ->setParameter('user', $user)
        ->getQuery()
        ->getSingleScalarResult();
}

    public function findNextPinPositionForUser(User $user): int
    {
        $max = $this->createQueryBuilder('c')
            ->select('MAX(c.pinPosition)')
            ->where('c.user = :user')
            ->setParameter('user', $user)
            ->getQuery()
            ->getSingleScalarResult();

        return ((int) $max) + 1;
    }

    public function compactPinPositionsForUser(User $user): void
    {
        $pinnedCredentials = $this->createQueryBuilder('c')
            ->where('c.user = :user')
            ->andWhere('c.pinPosition IS NOT NULL')
            ->setParameter('user', $user)
            ->orderBy('c.pinPosition', 'ASC')
            ->addOrderBy('c.id', 'ASC')
            ->getQuery()
            ->getResult();

        $position = 1;
        foreach ($pinnedCredentials as $credential) {
            if ($credential->getPinPosition() !== $position) {
                $credential->setPinPosition($position);
            }
            $position++;
        }
    }
}
