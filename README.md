# Lumiverse VN Mode

A [Lumiverse](https://github.com/prolix-oc/Lumiverse) extension with chat layouts that keep the middle of the screen free, so a character's Live2D or Spine model stays in view instead of disappearing behind the messages.

## Layouts

- **Visual novel window**: one text box at the bottom center of the chat, like a visual novel. It shows a page of the latest message at a time, split by paragraph (or by line), and you go back and forth with the ‹ › buttons, the arrow keys, a tap on the text or a swipe. Going past a message's first or last page goes on to the message before or after it, yours included. A page too long for the window gets a scrollbar.
  - Name plate with the speaker's name, and the swipe arrows of the latest reply on the window's top edge.
  - A reply being written shows in the window as it streams; when it's done, the window opens it on its first page.
  - **Latest** jumps back to the newest message, and the list button opens the whole chat as Lumiverse shows it (**Back to the story** returns to the window).
  - Messages are drawn by Lumiverse's own message renderer, so formatting, quote colors, your theme and font settings all carry over.
  - Settings: width and height (in % of the chat area and the screen, like the normal chat width), paragraphs per page, split at paragraphs or every line, text size, show or skip your own messages, tap to turn the page.
- **Left and right bubbles**: the normal chat, with the characters' messages in narrow bubbles on one side and yours on the other, so the middle stays clear. Bubble width, which side the characters get, and the width of the message input are all adjustable. Narrow bubbles get Lumiverse's compact card header (the message buttons in their own row above the name and date) in both the Minimal and Bubble message styles.
- **Normal**: Lumiverse's own chat, untouched.

A button in the chat's menu bar switches between the three, and so do the command palette entries *VN Mode: Switch Layout*, *Visual Novel Window*, *Left and Right Bubbles* and *Normal Chat*.

## Glass

The VN window, the bubbles and (optionally) the message input can be **Clear** (just a tint), **Blur** (the model shows through, blurred) or **Frosted** (blur with a fine grain, a light sheen and a bright edge). Opacity sets how much of the theme's color tints the glass, from 0% (only the blur) to 100% (solid); Blur sets how strong the blur is.

## Phones and tablets

The extension follows the screen's orientation. Portrait screens have their own window width and height and bubble width (by default the window takes the whole width there), and you can pick a different layout for portrait screens, for example bubbles when the phone is upright and the VN window when it's sideways. On short landscape screens the window gets tighter so more of the model shows. Widths never go below what the text and buttons need: bubbles stay at least 260px wide and the VN window 360px (or the whole chat area on a smaller screen). Swipe left or right on the window to turn pages.

## Install

In Lumiverse, open the Extensions panel and install from `https://github.com/isiggy/Lumiverse-VNmode`. The extension needs no permissions. Its settings are in the **VN** tab of the side drawer.

## Notes

- With the [Live2D](https://github.com/isiggy/Lumiverse-Live2d-Public) or [Spine](https://github.com/isiggy/Lumiverse-Spine-Public) extension, turn on its *Show model as chat background* option. In front mode the model sits on top of the chat and takes taps over itself, so the parts of the window behind the model can't be clicked.
- On Lumiverse versions without the message renderer for extensions (`message_preview`), the window falls back to a simpler renderer: paragraphs, bold, italic, inline code and quotes.
- Settings are stored per user on the server, and a copy in the browser puts the layout back right away after a reload.

## Development

See [CLAUDE.md](CLAUDE.md) for the layout, the build, and how to test in a local Lumiverse instance.

## License

MIT
