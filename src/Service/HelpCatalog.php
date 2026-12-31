<?php

namespace App\Service;

/**
 * The guides of the help centre, in the order they are shown.
 * Their words are in translations/site.{fr,en}.json, under help.t (subjects) and help.a (guides).
 */
final class HelpCatalog
{
    /** The day every guide was last checked against the product. */
    public const CHECKED_ON = '2026-12-31';

    /**
     * parts: number of paragraphs with a title, scene: templates/help_center/_scene.html.twig,
     * action and route: the button that does what the guide explains (help.do.<action>).
     */
    private const SUBJECTS = [
        'demarrer' => ['icon' => 'compass', 'guides' => [
            'creer-son-compte' => ['icon' => 'person', 'parts' => 3, 'scene' => 'nest', 'action' => 'register', 'route' => 'show_register'],
            'importer-identifiants' => ['icon' => 'import', 'parts' => 3, 'scene' => 'move', 'action' => 'switch', 'route' => 'site_switch'],
            'synchronisation-appareils' => ['icon' => 'device', 'parts' => 3, 'scene' => 'devices', 'action' => 'devices', 'route' => 'app_sessions_manager'],
            'application-mobile' => ['icon' => 'phone', 'parts' => 3, 'scene' => 'phone', 'action' => 'install', 'route' => 'app_install_app'],
        ]],
        'securite' => ['icon' => 'shield', 'guides' => [
            'chiffrement-explique' => ['icon' => 'shield', 'parts' => 4, 'scene' => 'cipher', 'action' => 'security', 'route' => 'app_security'],
            'aes-256-explique' => ['icon' => 'lock', 'parts' => 3, 'scene' => 'cipher', 'action' => 'security', 'route' => 'app_security'],
            'mot-de-passe-maitre' => ['icon' => 'unlocked', 'parts' => 3, 'scene' => 'mail', 'action' => 'reset', 'route' => 'app_forgot_password_request'],
            'activer-2fa' => ['icon' => 'mailcheck', 'parts' => 3, 'scene' => 'approve', 'action' => 'settings', 'route' => 'app_settings'],
            'audit-securite' => ['icon' => 'gauge', 'parts' => 3, 'scene' => 'check', 'action' => 'check', 'route' => 'app_security_checker'],
        ]],
        'generateur' => ['icon' => 'wand', 'guides' => [
            'utiliser-le-generateur' => ['icon' => 'wand', 'parts' => 3, 'scene' => 'maker', 'action' => 'generator', 'route' => 'app_public_generator'],
            'longueur-ideale' => ['icon' => 'sliders', 'parts' => 3, 'scene' => 'maker', 'action' => 'tester', 'route' => 'site_tester'],
            'securite-generateur' => ['icon' => 'refresh', 'parts' => 2, 'scene' => 'maker', 'action' => 'generator', 'route' => 'app_public_generator'],
        ]],
        'partage' => ['icon' => 'share', 'guides' => [
            'partager-identifiant' => ['icon' => 'share', 'parts' => 3, 'scene' => 'lend', 'action' => 'share', 'route' => 'shared_access_new'],
            'creer-un-groupe' => ['icon' => 'team', 'parts' => 3, 'scene' => 'share', 'action' => 'group', 'route' => 'app_team_new'],
            'depart-collaborateur' => ['icon' => 'logout', 'parts' => 3, 'scene' => null, 'action' => 'team', 'route' => 'app_team_index'],
            'limite-partages-gratuits' => ['icon' => 'plus', 'parts' => 2, 'scene' => null, 'action' => 'shares', 'route' => 'shared_access_index'],
            'revoquer-partage' => ['icon' => 'cut', 'parts' => 3, 'scene' => 'lend', 'action' => 'shares', 'route' => 'shared_access_index'],
        ]],
        'extension' => ['icon' => 'puzzle', 'guides' => [
            'installer-extension-chrome' => ['icon' => 'puzzle', 'parts' => 3, 'scene' => 'steps', 'action' => 'store', 'route' => null],
            'memoriser-un-compte' => ['icon' => 'key', 'parts' => 3, 'scene' => 'keep', 'action' => 'discover', 'route' => 'site_extension'],
            'installer-extension-firefox' => ['icon' => 'globe', 'parts' => 2, 'scene' => null, 'action' => 'discover', 'route' => 'site_extension'],
            'autofill-ne-fonctionne-pas' => ['icon' => 'warn', 'parts' => 4, 'scene' => 'fill', 'action' => 'extension', 'route' => 'app_extention'],
        ]],
        'abonnement' => ['icon' => 'card', 'guides' => [
            'difference-free-pro' => ['icon' => 'crown', 'parts' => 3, 'scene' => 'plans', 'action' => 'pricing', 'route' => 'site_pricing'],
            'passer-au-pro' => ['icon' => 'card', 'parts' => 3, 'scene' => null, 'action' => 'subscription', 'route' => 'app_subscription'],
            'annuler-abonnement' => ['icon' => 'pause', 'parts' => 2, 'scene' => null, 'action' => 'subscription', 'route' => 'app_subscription'],
        ]],
    ];

    /** @return array<string, array{icon: string, guides: array<string, array<string, mixed>>}> */
    public function subjects(): array
    {
        return self::SUBJECTS;
    }

    /** @return array{icon: string, guides: array<string, array<string, mixed>>}|null */
    public function subject(string $slug): ?array
    {
        return self::SUBJECTS[$slug] ?? null;
    }

    /** @return array{icon: string, parts: int, scene: ?string, action: string, route: ?string}|null */
    public function guide(string $subject, string $slug): ?array
    {
        return self::SUBJECTS[$subject]['guides'][$slug] ?? null;
    }
}
