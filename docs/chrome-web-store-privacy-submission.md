# Soumission Chrome Web Store — confidentialité

Élément : **MyKeyNest**  
ID : `llckfoodkfccmibgmpfiodjkpincnfid`  
Version : **1.5.0**, fichier `MYKEYNEST-extension-1.5.0.zip`

## Ce qui change depuis la 1.4.8

- L’extension peut mémoriser un compte après une connexion. Elle lit alors l’identifiant et le mot de passe envoyés : c’est une donnée nouvelle, à déclarer.
- Permissions ajoutées : `favicon`, `alarms`, et `privacy` en option. Chrome n’affiche aucun avertissement nouveau aux utilisateurs.
- Version minimale : Chrome 123. Les navigateurs plus anciens restent sur la 1.4.8.

## Ordre de déploiement

1. Déployer d’abord la web app : politique de confidentialité du 30/12/2026 et réglage « Mémoriser mes connexions ».
2. Ouvrir `https://key-nest.com/privacy` dans une fenêtre privée, sans être connecté.
3. Vérifier que la page répond directement en `200`, sans redirection vers la connexion, sans erreur et sans consentement requis pour la lire.
4. Vérifier aussi `https://key-nest.com/privacy?lang=en`.
5. Mettre ensuite à jour les informations de confidentialité du Chrome Web Store avec les textes ci-dessous.
6. Importer le ZIP de l’extension **1.5.0**, puis envoyer cette nouvelle version en examen.

## URL à renseigner

Dans le tableau de bord Chrome Web Store, ouvrir l’élément, puis **Confidentialité / Privacy practices** et renseigner exactement :

`https://key-nest.com/privacy`

Ne pas renseigner la page d’accueil, `/cgu`, une page nécessitant une connexion ou une URL qui redirige vers une autre rubrique.

## Finalité unique proposée

> MYKEYNEST permet à l’utilisateur authentifié d’accéder à son coffre de mots de passe, de remplir, à sa demande, les formulaires de connexion sur les sites qu’il consulte et, s’il l’a activé, d’ajouter à ce coffre les comptes avec lesquels il se connecte. L’extension identifie localement le domaine et la présence d’un formulaire de connexion afin de proposer les identifiants autorisés correspondant à ce site.

## Justifications des permissions

### `storage`

> Utilisée pour conserver localement le jeton de connexion, l’identifiant technique d’installation et les préférences nécessaires au fonctionnement de l’extension. Les mots de passe ne sont pas conservés durablement par l’extension.

### `tabs`

> Utilisée pour identifier l’onglet actif et son domaine afin de rechercher les identifiants correspondants, envoyer la commande de remplissage à cet onglet et ouvrir les pages MYKEYNEST demandées par l’utilisateur.

### `favicon`

> Utilisée pour afficher le logo des sites à côté des comptes de l’utilisateur. Ces images viennent du navigateur, restent sur l’appareil et ne sont pas accessibles aux pages web.

### `alarms`

> Utilisée pour effacer à l’heure prévue ce que l’extension ne garde que quelques minutes en mémoire : l’identifiant et le mot de passe d’une connexion que l’utilisateur n’a pas encore choisi de mémoriser. L’effacement a lieu même si l’utilisateur ne répond jamais.

### `privacy` (facultative)

> Demandée uniquement si l’utilisateur clique sur « Laisser faire MYKEYNEST » dans les réglages. Elle sert à une seule chose : lire et modifier `passwordSavingEnabled`, pour que le navigateur ne pose pas la même question que l’extension. Le réglage du navigateur est rétabli dès que l’utilisateur le demande, coupe la fonction ou déconnecte l’extension.

### Accès aux sites (`<all_urls>`)

> Nécessaire pour détecter localement les formulaires de connexion et remplir les identifiants sur les sites où l’utilisateur choisit d’utiliser MYKEYNEST. Si l’utilisateur a activé « Mémoriser mes connexions », l’extension lit aussi l’identifiant et le mot de passe au moment où il envoie un formulaire de connexion, pour lui proposer de les garder dans son coffre. Elle n’enregistre ni ses frappes, ni son historique de navigation.

### Accès hôte `https://key-nest.com/*`

> Nécessaire pour communiquer avec l’API officielle MYKEYNEST : association du compte, authentification, récupération des entrées autorisées, contrôle des droits et remplissage demandé par l’utilisateur.

Les accès `127.0.0.1` et `localhost` servent uniquement au développement local. Si Google demande pourquoi ils figurent dans le paquet Store, créer idéalement un manifeste de production qui ne les contient pas.

## Catégories de données à déclarer

Déclarer au minimum les catégories réellement traitées par l’extension, y compris quand le traitement est uniquement local :

- **Informations personnellement identifiables** : adresse e-mail, nom et informations des membres/partages affichés dans l’extension.
- **Informations d’authentification** : noms d’utilisateur, mots de passe récupérés sur action explicite, jeton d’accès, code d’association et identifiant d’installation. Si l’utilisateur a activé la fonction : l’identifiant et le mot de passe du formulaire de connexion qu’il vient d’envoyer.
- **Historique Web / activité de navigation** : domaine ou URL de l’onglet actif utilisé pour faire correspondre les identifiants. Préciser que cette donnée n’est pas utilisée pour créer un historique ni à des fins publicitaires.
- **Contenu de sites Web** : structure des formulaires de connexion détectée localement afin d’effectuer l’auto-remplissage, et nom du site lorsqu’un compte est mémorisé.

Ne pas cocher les données financières, de santé, de localisation ou les communications personnelles. L’extension n’enregistre pas non plus l’activité de l’utilisateur (frappes, clics) : elle lit deux champs une seule fois, à l’envoi du formulaire, ce que couvrent les informations d’authentification.

Pour chaque catégorie cochée, indiquer que l’usage sert uniquement la fonctionnalité principale, la sécurité du compte et la prévention des abus. Certifier l’absence de vente, de publicité personnalisée, de transfert à des courtiers et d’usage pour le crédit.

## Information et accord dans l’extension

Le règlement demande d’informer l’utilisateur et d’obtenir son accord **avant** de lire ses données, dans l’interface du produit et pas seulement dans la politique de confidentialité. L’extension pose donc la question une seule fois, sous le champ d’un site inconnu ou dans sa fenêtre :

> **Mémoriser vos connexions ?** À chaque connexion, MYKEYNEST lit l’identifiant et le mot de passe que vous envoyez. S’ils sont nouveaux, il vous demande s’il doit les garder. Sans votre accord, il les efface.

Réponses possibles : « Activer » ou « Non merci ». Tant que personne n’a répondu, rien n’est lu. Le choix se change ensuite dans les réglages de l’extension ou sur la page « Extension » du site. Ne pas activer cette fonction d’office dans une prochaine version.

## Description du Store

Ajouter ce paragraphe, et remplacer les captures qui montrent l’ancienne interface :

> Mémorisez vos comptes en vous connectant. Si vous l’activez, MYKEYNEST lit l’identifiant et le mot de passe quand vous vous connectez à un site, puis vous demande s’il doit les garder dans votre coffre. Sans votre accord, il les efface.

## Déclaration Limited Use

La politique publique contient la déclaration demandée :

> The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.

Dans le tableau de bord, accepter les certifications Limited Use uniquement après avoir vérifié que toutes les déclarations correspondent aux comportements actuels du paquet envoyé.

## Texte d’accompagnement pour le nouvel examen

> Bonjour, la version 1.5.0 renouvelle l’interface et ajoute une fonction : mémoriser un compte après une connexion. Cette fonction reste inactive tant que l’utilisateur n’a pas donné son accord dans l’extension, où nous précisons les données lues et leur usage. L’identifiant et le mot de passe lus restent dix minutes au maximum dans `chrome.storage.session`, ne sont jamais écrits sur le disque et ne sont envoyés au coffre de l’utilisateur, en HTTPS, que s’il choisit de les mémoriser. Permissions ajoutées : `favicon`, `alarms`, et `privacy` en option. La politique de confidentialité https://key-nest.com/privacy décrit ces changements.

## Contrôle final avant envoi

- La page `/privacy` fonctionne hors connexion et sur mobile.
- Le lien du Store est exactement celui de la politique, sans redirection.
- Les déclarations de données correspondent au comportement du code.
- Toutes les permissions du manifeste ont une justification.
- Les captures et la description du Store décrivent clairement le coffre, l’auto-remplissage et la mémorisation des connexions.
- Le paquet importé affiche la version `1.5.0`.
- Aucune clé, aucun token et aucun fichier `.env` ne sont inclus dans le ZIP.

## Documentation officielle

- https://developer.chrome.com/docs/webstore/program-policies/policies
- https://developer.chrome.com/docs/webstore/program-policies/disclosure-requirements
- https://developer.chrome.com/docs/webstore/program-policies/privacy
- https://developer.chrome.com/docs/webstore/cws-dashboard-privacy
- https://developer.chrome.com/docs/webstore/program-policies/user-data-faq
- https://developer.chrome.com/docs/webstore/troubleshooting
