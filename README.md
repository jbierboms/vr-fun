# Monster Arena (WebXR + Multiplayer)

Ein simples asymmetrisches Browser-Spiel:

- **VR-Spieler** steht in der Mitte und wehrt Zombies mit Katana, Pistole oder Shotgun ab.
- **PC-Spieler** sieht die Arena von oben und spawnt per Klick Monster auf dem gelben Ring. Die Monster laufen auf den VR-Spieler zu.

Es gibt keinen eigenen Server. Die Seite ist rein statisch (GitHub Pages), die Spieler verbinden sich per WebRTC
über [PeerJS](https://peerjs.com). Der öffentliche PeerJS-Server wird nur für den Verbindungsaufbau gebraucht.

## Spielen

1. PC: Seite öffnen → **„PC: Monster-Meister“** → 4-stelliger Code erscheint.
2. VR-Brille: Seite im Browser öffnen → Code eingeben → **„VR: Beitreten“** → **ENTER VR**.
3. PC: Klick auf die Arena = Monster an dieser Stelle des Rings, Leertaste = zufälliger Spawn, R = Neustart.

## Waffen und Warnpfeile

In VR wechselt der Griffknopf oder der linke Trigger zur nächsten Waffe. Der rechte Trigger greift an. Am Desktop wählst du per Zahlentaste oder Schaltfläche, ziehst die Maus zum Umsehen und greifst per Klick an.

1. **Katana** trifft mehrere Gegner bis 2,3 m vor dir. Eine kurze Handgelenkbewegung löst in VR einen Hieb aus. Halte den rechten Trigger oder die Maustaste für schnelle Schlagfolgen gedrückt.
2. **Pistole** ist die Startwaffe für gezielte Einzelschüsse.
3. **Shotgun** trifft mehrere Gegner mit einer breiten Schrotladung und braucht danach kurz zum Nachladen.

Die gelben Pfeile zeigen relativ zur Blickrichtung auf die Zombies. Unten bedeutet hinter dir. Ab drei Metern Abstand pulsieren die Pfeile rot.

## PC-Vorschau und Hintergrundbetrieb

Oben rechts zeigt der PC die Blickrichtung des VR-Spielers samt Waffe und Schüssen. Ein grüner Punkt bedeutet, dass die Kopfposition übertragen wird. Die Vorschau wird aus den Spieldaten in 16:9 gezeichnet. Der Bildausschnitt kann von der Brille abweichen. Auf der Karte zeigt der blaue Kegel die Blickrichtung.

Die aktive Spielerseite berechnet Bewegung, Schaden und Treffer selbst. So läuft der Kampf in der Brille weiter, wenn der PC-Tab im Hintergrund ist. Ohne aktiven Schützen übernimmt der PC. Beide Seiten müssen geöffnet und verbunden bleiben. Sind beide Geräte im Ruhezustand, können keine Live-Updates übertragen werden.

## Hosting

GitHub Pages: *Settings → Pages → Deploy from a branch*, Branch wählen, Ordner `/ (root)`.
WebXR braucht HTTPS, das liefert GitHub Pages bereits mit.

Lokal: `npx serve .` (für VR auf der Brille aber HTTPS nötig).

Optional eigener PeerJS-Server: `?peerhost=HOST&peerport=PORT&peerpath=/&peersecure=1` an die URL hängen.
