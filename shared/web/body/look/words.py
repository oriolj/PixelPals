#!/usr/bin/env python3
"""Writes words.ts: what CLIP's text half says about the words we look for, minus what it says about their opposites.

The game never runs this. Only after changing the words (needs PyTorch; downloads CLIP's weights):
    uv venv /tmp/clip && uv pip install --python /tmp/clip torch open_clip_torch && /tmp/clip/bin/python words.py
Then the weights in rules.ts must be fitted again: they belong to these words.
"""
import json, pathlib
import open_clip, torch

BARE = ["a person with nothing on the head", "a bare head with hair", "a person with short hair", "a person with long hair"]
# Skin by words and not only by its brightness, which says more about the lamp: see skinOf in decide.ts.
# Light faces in the shade are among the opposites: a lamp behind somebody made them dark otherwise. It only picks the avatar's paint.
DARK = ["a face with dark brown skin in good light", "a person of African descent", "a dark-skinned person"]
LIGHT = ["a pale face in the shade", "a pale face in a dark room", "a person of European descent", "a light-skinned person"]
HAIRS = ["black", "brown", "blond", "red", "grey"]
def hair(colour): return [f"a person with {colour} hair", f"a child with {colour} hair", f"{colour} hair"]
WORDS = {  # name: (which patch, like this, not like this)
    "cap": ("head", ["a person wearing a baseball cap", "a cap with a visor on the head", "a child wearing a cap", "a man wearing a baseball cap", "a person wearing a sun visor"], [*BARE, "a bald head"]),
    "beanie": ("head", ["a person wearing a beanie", "a person wearing a knitted winter hat", "a child wearing a woolly hat", "a person wearing a knit cap"], [*BARE, "a person wearing a baseball cap", "a person wearing a helmet"]),
    "otherHat": ("head", ["a person wearing a helmet", "a person wearing a headband", "a person wearing a wide-brimmed hat", "a person wearing a fedora"], BARE),
    # Things and not people, on a close-up of the eyes: with "a person wearing glasses" on the whole head half of all glasses were missed.
    "glasses": ("eyes", ["eyeglasses", "glasses with a black frame", "a close-up of eyes behind glasses", "spectacles on a nose"], ["bare eyes", "a close-up of eyes", "a close-up of a nose and eyes", "eyebrows"]),
    "beard": ("mouth", ["a man with a beard", "a bearded man", "a man with a full beard", "a face with a beard"], ["a clean-shaven man", "a woman", "a child", "a face without a beard", "a smooth face"]),
    "man": ("head", ["a man", "the face of a man"], ["a woman", "the face of a woman", "a child", "the face of a child"]),
    "childFace": ("head", ["the face of a child", "the face of a little boy", "the face of a little girl", "a toddler's face"], ["the face of an adult", "the face of a man", "the face of a woman", "a teenager's face"]),
    "longHair": ("head", ["a person with long hair", "a woman with long hair", "a girl with long hair", "shoulder-length hair", "a ponytail"], ["a person with short hair", "a man with short hair", "a boy with short hair", "a bald man"]),
    "darkSkin": ("head", DARK, LIGHT),
    "darkBust": ("bust", DARK, LIGHT),
    **{f"{colour}Hair": ("head", hair(colour), [t for c in HAIRS if c != colour for t in hair(c)]) for colour in HAIRS},
    "child": ("whole", ["a photo of a child", "a photo of a little boy", "a photo of a little girl", "a toddler", "a five year old child"], ["a photo of an adult", "a photo of a man", "a photo of a woman", "a teenager", "a grown-up"]),
    "skirt": ("whole", ["a person wearing a skirt", "a person wearing a dress", "a girl in a dress", "a woman in a skirt"], ["a person wearing trousers", "a person wearing shorts", "a person wearing jeans", "a man in shorts"]),
    "wrapped": ("neck", ["a neck gaiter", "a neck warmer", "a bandana round the neck", "a snood"], ["a bare neck", "a throat", "a collar", "a t-shirt neckline"]),
    "open": ("bust", ["an open jacket over a t-shirt", "a person wearing an unzipped jacket with a t-shirt under it", "an open hoodie over a t-shirt", "an unbuttoned coat over a shirt"],
             ["a person in a t-shirt", "a person in a closed jacket zipped up to the neck", "a person in a sweater", "a person in a shirt and tie", "a t-shirt with a print on the chest"]),
    "sleeves": ("whole", ["a person wearing long sleeves", "a person in a jacket", "a person in a long-sleeved shirt"], ["a person wearing short sleeves", "a person in a t-shirt", "bare arms", "a sleeveless top"]),
    "trousers": ("whole", ["a person wearing long trousers", "a person wearing jeans", "legs covered by trousers"], ["a person wearing shorts", "bare legs", "bare knees"]),
}

# One of several: the kinds compete with each other, and the opposite of all of them is in the list too. name: (patch, {kind: words})
KINDS = {
    "hairline": ("head", {"bald": ["a bald man", "a bald shiny head", "a shaved head"], "sides": ["a bald man with short hair on the sides", "a man with male pattern baldness", "a balding man with a bald top"],
                          "hair": ["a person with a full head of hair", "a person with short hair", "a person with long hair"], "hat": ["a person wearing a hat", "a person wearing a cap"]}),
    "beardShape": ("mouth", {"goatee": ["a man with a goatee", "a goatee and moustache", "a circle beard round the mouth"], "beard": ["a man with a full beard", "a bushy beard on the cheeks", "a long beard"],
                             "moustache": ["a man with only a moustache", "a moustache and a shaved chin"]}),
    "beardColor": ("mouth", {"black": ["a black beard"], "brown": ["a brown beard", "a dark brown beard"], "blond": ["a blond beard"], "red": ["a red beard", "a ginger beard"], "grey": ["a grey beard", "a white beard"]}),
    "frames": ("eyes", {"square": ["rectangular glasses", "square glasses frames"], "round": ["round glasses", "oval glasses frames"]}),
    "topStyle": ("bust", {"tee": ["a person in a t-shirt", "a t-shirt with a round neck"], "sweater": ["a person in a sweater", "a knitted jumper"],
                          "halfzip": ["a person in a half-zip fleece", "a quarter-zip pullover with a short zip at the collar"], "zip": ["a person in a zipped jacket", "a jacket with a full-length zip"],
                          "hoodie": ["a person in a hoodie", "a hooded sweatshirt with cords"], "shirt": ["a person in a button-up shirt", "a shirt with a collar and buttons"]}),
    "neck": ("neck", {"none": ["a person with a bare neck"], "collar": ["a person in a jacket with a high collar", "a person in a zipped fleece"], "tie": ["a person in a shirt and tie", "a person in a polo shirt"],
                      "buff": ["a person with a neck gaiter under the jacket", "a cyclist with a buff round the neck", "a person with a patterned neck warmer"], "scarf": ["a person wearing a scarf", "a person wearing a bandana round the neck"]}),
}

model = open_clip.create_model("ViT-B-32-quickgelu", pretrained="openai").eval()
tokens = open_clip.get_tokenizer("ViT-B-32-quickgelu")

@torch.no_grad()
def mean(texts):
    full = [t if t.startswith("a photo") else f"a photo of {t}" for t in texts]
    return torch.nn.functional.normalize(model.encode_text(tokens([f"{t}." for t in full])), dim=-1).mean(0)

numbers = lambda v: f"[{','.join(str(round(x * 1e4)) for x in v.tolist())}].map(small)"
words = [f"  {name}: {{ of: '{of}', like: {numbers(mean(yes) - mean(no))} }}," for name, (of, yes, no) in WORDS.items()]
kinds = [f"  {name}: {{ of: '{of}', like: {{\n" + "".join(f"    {k}: {numbers(mean(t))},\n" for k, t in like.items()) + "  } }," for name, (of, like) in KINDS.items()]
out = pathlib.Path(__file__).with_name("words.ts")
out.write_text("""/**
 * Written by words.py, do not edit. For every word 512 numbers: which way in CLIP's space a picture leans when it shows it.
 */
const small = (v: number) => v / 1e4;
/** The parts of the picture CLIP looks at: see crops.ts. */
export type Part = 'whole' | 'head' | 'eyes' | 'mouth' | 'neck' | 'bust';
/** Yes or no: a word against its opposite. */
export const WORDS = {
""" + "\n".join(words) + "\n} satisfies Record<string, { of: Part; like: number[] }>;\nexport type Word = keyof typeof WORDS;\n" + """/** Which one of several. */
export const KINDS = {
""" + "\n".join(kinds) + "\n} satisfies Record<string, { of: Part; like: Record<string, number[]> }>;\nexport type Kinds = { [G in keyof typeof KINDS]: Record<keyof (typeof KINDS)[G]['like'], number> };\n")
