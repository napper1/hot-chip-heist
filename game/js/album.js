function addText(parent, tag, text, className = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  parent.append(node);
}

function buttonLabel({ active, found }) {
  if (active) return "Keep looking";
  return found ? "Fly it again" : "Start looking";
}

// The Secret Sydney album: each place is a clue until it's found, then a postcard.
export class Album {
  constructor(panel, takePhoto, onChoose) {
    this.panel = panel;
    this.postcards = panel.querySelector("#postcards");
    this.takePhoto = takePhoto;
    this.onChoose = onChoose;
  }

  get isOpen() {
    return !this.panel.hidden;
  }

  open(quests, latest = null) {
    const found = quests.filter((quest) => quest.found).length;
    this.panel.querySelector("#found").textContent = `${found} of ${quests.length} found`;
    const cards = quests.map((quest) => this.buildCard(quest));
    this.postcards.replaceChildren(...cards);
    this.panel.hidden = false;
    this.panel.scrollTop = 0;
    this.panel.querySelector("#album-back").focus();
    if (latest) cards[quests.indexOf(latest)].scrollIntoView({ block: "center" });
  }

  buildCard(quest) {
    const { teaser, title, place, story, visit } = quest.details;
    const card = document.createElement("article");
    if (quest.found) {
      card.append(this.takePhoto(quest));
      addText(card, "h2", title);
      addText(card, "p", place, "place");
      addText(card, "p", story);
      addText(card, "p", visit);
    } else {
      addText(card, "h2", teaser);
      addText(card, "p", "Somewhere in Sydney", "place");
      for (const clue of quest.clues) addText(card, "p", clue);
    }
    const button = document.createElement("button");
    button.textContent = buttonLabel(quest);
    button.addEventListener("click", () => this.onChoose(quest));
    card.append(button);
    return card;
  }

  close() {
    this.panel.hidden = true;
  }
}
