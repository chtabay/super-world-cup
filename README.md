# ⚽ SUPER WORLD CUP

**L'héritier spirituel de Nintendo World Cup (NES, 1990)** — un jeu de football arcade rétro
en version navigateur, jouable sur mobile contre l'IA.

100 % statique : HTML5 Canvas + modules ES, **aucun build, aucune dépendance**.
Les sprites pixel-art (8 directions, course, tacle glissé) sont générés par
[PixelLab](https://pixellab.ai) ; le reste (terrain, ballon, tribunes, sons chiptune) est
généré par code.

## Lancer le jeu

N'importe quel serveur statique fait l'affaire :

```bash
npx http-server -p 8321 -c-1 .
# puis ouvrir http://localhost:8321
```

## Comment jouer

Football 5 contre 5 (4 joueurs de champ + gardien), murs autour du terrain — pas de
touches, comme sur NES. 2 mi-temps de 90 secondes. Stades variés : herbe, terre battue
(tout le monde ralentit) ou glace (ça glisse !).

| Action | Mobile | Clavier |
|---|---|---|
| Se déplacer | joystick virtuel (gauche) | flèches / WASD / ZQSD |
| Tir (maintenir = **tir spécial** ⚡, stick = viser le poteau) | bouton **A** | X, L ou Espace |
| **Reprise de volée** (sur une passe/un centre qui arrive) | bouton **A** | X, L ou Espace |
| Passe (longue distance = centre en cloche) | bouton **B** | C, V ou K |
| Tacle glissé (en défense) | bouton **A** | X, L ou Espace |
| Changer de joueur (en défense) | bouton **B** | C, V ou K |
| Grande relance aérienne (votre gardien a la balle) | **A** | X |
| Passe courte au sol (votre gardien a la balle) | **B** | C |
| Pause | icône ⏸ en haut à droite | P / Échap / Entrée |

### Marquer des buts

- **Visez les coins** : le stick pendant le tir oriente la frappe. Un tir croisé peut
  prendre le gardien à **contre-pied** ; un tir en plein centre finit dans ses bras.
- **Reprise de volée** : pressez Tir au moment où une passe arrive — frappe instantanée.
  Sur un ballon **aérien** (centre long, dégagement), la reprise déclenche le **tir
  spécial de l'équipe**, comme les reprises acrobatiques de la NES.
- **Tir spécial** (jauge chargée à fond) : chaque équipe a le sien —
  ☄️ COMÈTE (FRA), 🍌 BANANE (BRA), 🛡 PANZER (GER, renverse les joueurs),
  👻 FANTÔME (ITA, la balle disparaît), ⚡ ZIGZAG (ESP), 🌩 FOUDRE (ENG, accélère),
  🌀 TORNADE (ARG), ✨ ÉCLAIR (JPN, avance par à-coups).
  Le gardien ne les arrête qu'une fois sur cinq — et parfois le tir le transperce.
- **Suivez les rebonds** : une claquette du gardien laisse un ballon chaud dans la surface.

8 équipes nationales avec stats distinctes (attaque / défense / vitesse), 3 niveaux de
difficulté.

### Compose ton équipe (façon NBA Jam)

Chaque nation a un effectif de **6 joueurs nommés** aux profils différents (le sprinteur
VIT ★★★★★, le sniper TIR ★★★★★, la star complète, le tank tacleur TAC ★★★★★, le chien
de garde rapide, le relanceur qui frappe de loin). Avant le match, tu choisis **2
attaquants et 2 défenseurs** — les stats individuelles jouent sur la vitesse, la
précision et la puissance de tir, la vitesse et la récupération du tacle. L'IA compose
sa propre équipe à chaque match, et le nom du buteur s'affiche sous la bannière de but.

### L'esprit cartoon

Comme sur NES, la douleur est un spectacle : le joueur taclé écarquille des **yeux
énormes** en hurlant (étoiles autour de la tête, onomatopée POW!/BAM!/AÏE!, effet
squash à l'impact), les victimes du Panzer et des super tirs finissent **KO couchées
par terre**, le buteur **saute de joie** pendant que le gardien battu transpire à
grosses gouttes. Poussière sur les glissades et plongeons.

## Architecture

```
index.html            coquille + calques tactiles
css/style.css         plein écran, boutons tactiles
js/
  constants.js        dimensions terrain, physique, helpers
  teams.js            8 équipes (palettes, stats, formations)
  game.js             ★ simulation déterministe du match (pas fixe 60 Hz, PRNG seedé)
  ai.js               IA d'équipe (porteur, pressing, démarquage, gardien)
  input.js            clavier + joystick virtuel / boutons tactiles
  render.js           rendu canvas (caméra, sprites, HUD, effets, écrans)
  sprites.js          chargement PixelLab + recoloration des maillots par équipe
  audio.js            SFX + musique chiptune WebAudio (zéro asset)
  main.js             boucle, écrans (titre / sélection / match / résultat)
assets/
  manifest.json       index des frames
  player/*.png        sprites PixelLab (1 personnage source, maillot rouge)
```

### Choix pensés pour le futur mode en ligne 1c1

La logique de jeu (`game.js` + `ai.js`) est **déterministe et découplée du rendu** :

- pas fixe de 60 Hz (`Match.step()`), aucune dépendance à `requestAnimationFrame` ;
- PRNG seedé (`setSeed`) : deux clients avec la même graine et les mêmes entrées
  produisent exactement le même match ;
- les entrées passent par un seul point (`Match.setHumanInput`) — il suffit d'ajouter un
  second camp (`humanSide` supporte déjà 0, 1 ou `null` pour IA vs IA) et d'échanger les
  entrées par tick (lockstep) via WebRTC/WebSocket, à la façon de
  [Pyramides](https://github.com/chtabay/Pyramides).

### Recoloration des maillots

Un seul personnage PixelLab (maillot rouge) sert pour les 16 joueurs : au chargement, les
pixels à dominante rouge sont remappés vers la couleur du maillot de chaque équipe en
préservant l'ombrage (`sprites.js`). Le gardien utilise la couleur d'accent.

## Crédits

- Concept original : *Nintendo World Cup* / *Nekketsu Kōkō Dodgeball Bu: Soccer Hen* (Technōs Japan, 1990)
- Sprites : générés avec [PixelLab](https://pixellab.ai)
- Code : vibe-codé avec Claude Code
