# UI Description

All visible text, buttons, prompts and card content should be in Polish.
The interface should be designed for phones first, work in iOS and
Android browsers, and remain usable on desktop.

## 1. Join screen

-   Room name or code.
-   Username field.
-   Room password field only if the room requires one.
-   Join button.
-   No account creation or email fields.

## 2. Lobby

-   Room name/code.
-   List of connected players and connection status.
-   QR code and shareable invitation link.
-   Queue order. The administrator can arrange the order before
    starting; the default is join order.
-   Administrator-only game settings and **ROZPOCZNIJ GRĘ** button.
-   Players who join after the game starts are appended to the queue.

## 3. Main game screen

Keep the layout uncluttered: - Large, readable card in the centre. -
Clear visual indication of the active player (for example, a blue border
and an active-player label). - Only the active player sees/enables the
**PRZEKAŻ** and **POMIŃ** actions. - **PRZEKAŻ** opens a simple player
selector. - A received-card counter in one corner. - A **RANKING**
button in another corner, opening a leaderboard popup. - Everyone sees
the same current card and active-player status.
Also add **USTAWIENIA** button for somethin like generating a invitation likn/ qr code

## 4. Skip-vote popup

Shown to every player except the active player after a skip is
requested: - The current card or a short prompt for context. - **ZGADZAM
SIĘ** - **NIE ZGADZAM SIĘ** - **POMIŃ GŁOSOWANIE**

The popup should close after the player responds. A qualifying agreement
resolves the vote according to the current threshold, so theres no need to wait for everybody to vote

## 5. Leaderboard popup

A compact list showing: - Player name. - Received cards. - Skipped
cards.

No elaborate scoring, badges or animations in the first version.

## 6. Administrator screens

### Login

-   Username and password.
-   No registration or password-reset flow is required for the initial
    version; credentials are provisioned manually in the database.

### Create/configure game

-   Game name.
-   Optional room password.
-   Category selection. (all are selected by default)
-   Queue mode/order.
-   Skip threshold.
-   Create game button.

### During the game

-   Start, pause and end controls.
-   Notification when the card pool is exhausted, with the option to
    enable repetition or end the game.

## 7. Visual and interaction principles

-   Mobile-first and responsive.
-   Minimal animations; prioritise speed and clarity.
-   Large touch targets and readable typography.
-   Avoid unnecessary images and heavy effects.
-   Provide clear loading, disconnected and reconnecting states.
-   Do not rely on colour alone to communicate whose turn it is.
