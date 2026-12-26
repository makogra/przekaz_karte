# Game Plan and Rules

## 1. Room and lobby

1.  The administrator creates a game and chooses its settings and card
    categories.
2.  The system creates a room and join link/QR code.
3.  Players join with a username and, if configured, the room password.
4.  Players can generate invitation QR codes for others, including after
    the game starts.
5.  The administrator can choose the player queue order. The default is
    join order; a custom order should allow players to be arranged to
    reflect where they are sitting.
6.  Players joining during a game are appended to the end of the queue
    by default.

## 2. Main turn flow

1.  The server selects a card and displays the same card to all players.
2.  The current active player is visibly highlighted.
3.  The active player presses **PRZEKAŻ** and chooses a recipient from the player list
4.  The recipient's **received cards** counter increases.
5.  The next active player is selected from the configured queue. The
    recipient and next active player are independent; receiving a card
    does not automatically make someone the next active player.
6.  The server selects and displays the next card.

The queue should be represented as an ordered list of player IDs, so
join order and custom order can be supported without changing the turn
engine.

## 3. Skipping a card

1.  The active player presses **POMIŃ**.
2.  Every other player receives a popup with:
    -   **ZGADZAM SIĘ**
    -   **NIE ZGADZAM SIĘ**
    -   **POMIŃ GŁOSOWANIE**
3.  One agreement from a player other than the active player is enough
    to skip the card by default.
4.  Disagree and dismiss both close that player's popup; they do not
    count as an agreement.
5.  Once the skip threshold is reached, the vote resolves: mark the card
    as skipped, increase the active player's skipped-card counter and
    give the active player a new card. The active player remains active.

For the initial implementation, the first qualifying agreement can
resolve the vote immediately. Keep the threshold and eligible-voter
rules configurable so alternative voting methods can be added later.

## 4. Leaderboard and statistics

Show a simple leaderboard with: - Player username. - Number of cards
received. - Number of cards skipped by that player while active.

Do not track cards passed as a separate leaderboard statistic for the
first version. Card exposure history is still required internally for
card selection, even if it is not shown on the leaderboard.

## 5. Card selection and repetition

-   Use only cards from categories enabled for the current game.
-   Avoid repeating a card within the same game while eligible unused
    cards remain.
-   Across games, prioritise cards that have been seen by the fewest
    players in the current group.
-   Record card exposure per player, per game, and timestamp.
-   If no unused eligible cards remain:
    -   Notify the administrator.
    -   Repetition is disabled by default.
    -   The administrator can choose to enable repetition or end the
        game.
-   If repetition is enabled, previously displayed cards may become
    eligible again.

## 6. Initial configurable settings

-   Game/room name.
-   Optional room password.
-   Enabled card categories. (default: all available categories are chossen)
-   Player queue: join order or custom order.
-   Skip threshold (default: one agreement).
-   Eligible voters (default: everyone except the active player).

Keep the first version's settings panel small. More voting rules and
queue modes can be introduced after play-testing.
