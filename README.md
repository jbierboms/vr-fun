# Monster Arena (WebXR + Multiplayer)

Zwei Spieler spielen im Browser. Beide können Maus und Tastatur benutzen. Der Schütze kann auch mit einer WebXR-Brille beitreten.

## Start

1. Der Monster-Meister öffnet die Seite und klickt auf **Raum erstellen**.
2. Der Schütze gibt den vierstelligen Code auf dem zweiten Gerät ein und klickt auf **Als Schütze beitreten**.
3. Am PC aktiviert ein Klick in die Arena die freie Maussicht. Mit **Esc** wird die Maus wieder frei. In der Brille startet **ENTER VR** die VR-Sitzung.

## Steuerung

| Aktion | Monster-Meister | Schütze |
| --- | --- | --- |
| Gehen und sprinten | WASD und Shift | WASD und Shift |
| Ducken | C halten im Raum | C halten |
| Umsehen | Maus oder Pfeiltasten im Raum | Maus oder Pfeiltasten |
| Linksklick | Zombie platzieren | Angreifen |
| M | Zwischen Karte und Raum wechseln | |
| Leertaste | Springen im Raum, zufälliger Zombie auf der Karte | Springen |
| R | Runde neu starten | |
| 1, 2, 3 | | Katana, Pistole, Shotgun |
| Rechtsklick | | Mit dem Katana vorschnellen und schlagen |

In VR bewegt der linke Stick den Schützen in Blickrichtung. Drücke den Stick zum Sprinten. Auf Controllern mit Standardbelegung springst du mit A und duckst dich mit B. Du kannst dich auch selbst ducken. Der Griffknopf oder der linke Trigger wechselt die Waffe. Der rechte Trigger greift an.

## Arena

- Auf der Karte platzierst du Zombies per Klick auf freien Boden. Im Raum zielst du dazu mit dem Fadenkreuz auf den Boden. Grün markiert gültige Positionen. Direkt im Schützen, innerhalb von 1,1 m um ihn und in Hindernissen können keine Zombies erscheinen.
- Der Schütze trägt Blau, der Monster-Meister Violett. Der Monster-Meister bleibt im Raum außerhalb des Kampfes und kann nicht getroffen werden. Die Vorschau oben rechts zeigt die Blickrichtung des Schützen in 16:9.
- Zombies umgehen die Kisten, Generatoren und Absperrungen. Hohe Deckung fängt Schüsse ab. Über niedrige Barrieren kannst du hinwegschießen oder mit Anlauf springen. Grüne Medipacks heilen beim Aufsammeln bis zu 25 HP und erscheinen beim Neustart wieder.
- Die Pfeile zeigen relativ zur Blickrichtung auf die Zombies. Unten bedeutet hinter dir. Bei höchstens drei Metern Abstand pulsieren die Pfeile rot.

## Waffen

1. **Katana** trifft, wenn die bewegte Schneide einen Gegner berührt. Geh nah ran und richte den Blick auf die gewünschte Schnitthöhe. Ein Hieb kann mehrere Zombies erwischen. Deckung stoppt die Klinge. Halte die linke Maustaste oder den rechten Trigger für zwei diagonale Hiebe und einen breiten Querschnitt mit goldener Spur. In VR kannst du die Klinge auch direkt mit dem rechten Controller schwingen.
2. **Pistole** ist die Startwaffe für gezielte Einzelschüsse.
3. **Shotgun** trifft mehrere Gegner mit einer breiten Schrotladung und braucht danach kurz zum Nachladen.

## Hintergrundbetrieb

Beide Seiten müssen geöffnet und verbunden bleiben. Während des Spiels berechnet die aktive Schützenseite Bewegung, Schaden und Treffer. So läuft der Kampf in der Brille weiter, wenn das Kartenfenster im Hintergrund ist. Ohne aktiven Schützen übernimmt der Monster-Meister.

## Hosting

GitHub Pages: *Settings → Pages → Deploy from a branch*, Branch wählen, Ordner `/ (root)`.
WebXR braucht HTTPS, das liefert GitHub Pages bereits mit.

Lokal: `npx serve .` (für VR auf der Brille aber HTTPS nötig).

Optional eigener PeerJS-Server: `?peerhost=HOST&peerport=PORT&peerpath=/&peersecure=1` an die URL hängen.


Die Spieler verbinden sich direkt per WebRTC über [PeerJS](https://peerjs.com). Der öffentliche PeerJS-Server wird nur für den Verbindungsaufbau gebraucht.

Die Tests für Bewegung, Wegfindung, Platzierung, Kollisionen und Medipacks laufen mit Node.js 24 über `node --test tests/arena.test.mjs`.

## Modelle

Die Blender-Szene [Arena.blend](art/Arena.blend) enthält das Katana mit Handschuh und die bewegliche Spielerfigur. Das Spiel lädt die GLB-Dateien aus `assets/` und färbt die Rüstung je nach Rolle ein.

Mit Blender 4.5 erzeugt `blender --background --factory-startup --python-exit-code 1 --python art/build_models.py` die Szene und beide GLB-Dateien neu. Der Befehl überschreibt manuelle Änderungen an diesen Dateien.
