function addText(parent, tag, text, className = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  parent.append(node);
}

// The Secret Sydney album: a clue until the place is found, then its postcard.
export class Album {
  constructor(panel, takePhoto) {
    this.panel = panel;
    this.card = panel.querySelector("article");
    this.takePhoto = takePhoto;
  }

  get isOpen() {
    return !this.panel.hidden;
  }

  open(quest) {
    const { title, place, story, visit } = quest.details;
    this.card.replaceChildren();
    if (quest.found) {
      this.card.append(this.takePhoto());
      addText(this.card, "h2", title);
      addText(this.card, "p", place, "place");
      addText(this.card, "p", story);
      addText(this.card, "p", visit);
    } else {
      addText(this.card, "h2", "Somewhere in Sydney…");
      for (const clue of quest.clues) addText(this.card, "p", clue);
      addText(this.card, "p", "No beam of light and no arrow this time. Follow your nose: the smell gets stronger as you get closer.", "place");
    }
    const button = this.panel.querySelector("#quest");
    button.textContent = quest.active ? "Keep looking" : quest.found ? "Fly it again" : "Start looking";
    this.panel.hidden = false;
    this.panel.scrollTop = 0;
    button.focus();
  }

  close() {
    this.panel.hidden = true;
  }
}
