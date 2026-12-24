/* YOUR abilities go here. Updates to the engine will not overwrite this file.
 * Anything registered here appears in the editor under Tools > Ability.
 *
 * Example: press G to hurl yourself upward.
 */
EF.ability('rocket', {
  label: 'Rocket hop (G)', gadget: true,
  use(game, player) {
    if (player.gadgetCd > 0) return;
    player.vy = -360;
    player.pogo = true;        // keeps the jump from being cut short
    player.gadgetCd = 1;
    game.spark(player.x + 4, player.y + player.h, '#f2a14a', 20, 90);
    EF.sfx('dash');
  }
});
