<?php

namespace App\Repository;

use App\Entity\Credential;
use App\Entity\Team;
use App\Entity\TeamCredentialPermission;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<TeamCredentialPermission>
 */
class TeamCredentialPermissionRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, TeamCredentialPermission::class);
    }

    public function allowsPasswordReveal(Team $team, Credential $credential): bool
    {
        $permission = $this->findOneBy([
            'team' => $team,
            'credential' => $credential,
        ]);

        // Existing team shares predate permissions and must keep their current full access.
        return !$permission instanceof TeamCredentialPermission || $permission->canRevealPassword();
    }

    /**
     * Same rule as allowsPasswordReveal(), in one query for a whole list.
     *
     * @param list<Team> $teams
     * @return array<string, true> "teamId:credentialId" of every password kept hidden
     */
    public function findHiddenPairs(array $teams): array
    {
        if ($teams === []) {
            return [];
        }

        $rows = $this->createQueryBuilder('permission')
            ->select('IDENTITY(permission.team) AS team', 'IDENTITY(permission.credential) AS credential')
            ->andWhere('permission.team IN (:teams)')
            ->andWhere('permission.canRevealPassword = false')
            ->setParameter('teams', $teams)
            ->getQuery()
            ->getArrayResult();

        return array_fill_keys(array_map(
            static fn (array $row): string => $row['team'].':'.$row['credential'],
            $rows,
        ), true);
    }
}
