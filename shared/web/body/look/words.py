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
DARK = ["a person with dark skin", "a person with very dark brown skin", "a face with deep brown skin"]
LIGHT = ["a person with light skin", "a person with pale skin", "a face with fair skin"]
HAIRS = ["black", "brown", "blond", "red", "grey"]
def hair(colour): return [f"a person with {colour} hair", f"a child with {colour} hair", f"{colour} hair"]
WORDS = {  # name: (which patch, like this, not like this)
    "cap": ("head", ["a person wearing a baseball cap", "a cap with a visor on the head", "a child wearing a cap", "a man wearing a baseball cap", "a person wearing a sun visor"], [*BARE, "a bald head"]),
    "beanie": ("head", ["a person wearing a beanie", "a person wearing a knitted winter hat", "a child wearing a woolly hat", "a person wearing a knit cap"], [*BARE, "a person wearing a baseball cap", "a person wearing a helmet"]),
    "otherHat": ("head", ["a person wearing a helmet", "a person wearing a headband", "a person wearing a wide-brimmed hat", "a person wearing a fedora"], BARE),
    "glasses": ("head", ["a person wearing glasses", "a person wearing sunglasses", "a child wearing glasses", "a face with eyeglasses"], ["a person without glasses", "a face without glasses", "bare eyes", "a person's face"]),
    "beard": ("head", ["a man with a beard", "a bearded man", "a man with a full beard", "a face with a beard"], ["a clean-shaven man", "a woman", "a child", "a face without a beard", "a smooth face"]),
    "man": ("head", ["a man", "the face of a man"], ["a woman", "the face of a woman", "a child", "the face of a child"]),
    "childFace": ("head", ["the face of a child", "the face of a little boy", "the face of a little girl", "a toddler's face"], ["the face of an adult", "the face of a man", "the face of a woman", "a teenager's face"]),
    "longHair": ("head", ["a person with long hair", "a woman with long hair", "a girl with long hair", "shoulder-length hair", "a ponytail"], ["a person with short hair", "a man with short hair", "a boy with short hair", "a bald man"]),
    "bald": ("head", ["a bald man", "a bald head", "a shaved head"], ["a person with hair", "short hair", "long hair", "a person wearing a hat"]),
    "darkSkin": ("head", DARK, LIGHT),
    "darkArms": ("whole", DARK, LIGHT),
    "tanSkin": ("head", ["a person with tanned skin", "a person with light brown skin", "a face with olive skin"], LIGHT),
    **{f"{colour}Hair": ("head", hair(colour), [t for c in HAIRS if c != colour for t in hair(c)]) for colour in HAIRS},
    "child": ("whole", ["a photo of a child", "a photo of a little boy", "a photo of a little girl", "a toddler", "a five year old child"], ["a photo of an adult", "a photo of a man", "a photo of a woman", "a teenager", "a grown-up"]),
    "skirt": ("whole", ["a person wearing a skirt", "a person wearing a dress", "a girl in a dress", "a woman in a skirt"], ["a person wearing trousers", "a person wearing shorts", "a person wearing jeans", "a man in shorts"]),
    "sleeves": ("whole", ["a person wearing long sleeves", "a person in a jacket", "a person in a long-sleeved shirt"], ["a person wearing short sleeves", "a person in a t-shirt", "bare arms", "a sleeveless top"]),
    "trousers": ("whole", ["a person wearing long trousers", "a person wearing jeans", "legs covered by trousers"], ["a person wearing shorts", "bare legs", "bare knees"]),
}

model = open_clip.create_model("ViT-B-32-quickgelu", pretrained="openai").eval()
tokens = open_clip.get_tokenizer("ViT-B-32-quickgelu")

@torch.no_grad()
def mean(texts):
    full = [t if t.startswith("a photo") else f"a photo of {t}" for t in texts]
    return torch.nn.functional.normalize(model.encode_text(tokens([f"{t}." for t in full])), dim=-1).mean(0)

lines = []
for name, (of, yes, no) in WORDS.items():
    like = mean(yes) - mean(no)
    lines.append(f"  {name}: {{ of: '{of}', like: [{','.join(str(round(v * 1e4)) for v in like.tolist())}].map(small) }},")
out = pathlib.Path(__file__).with_name("words.ts")
out.write_text("""/**
 * Written by words.py, do not edit. For every word 512 numbers: which way in CLIP's space a picture leans when it shows it.
 */
const small = (v: number) => v / 1e4;
/** `of`: the patch to compare with. */
export const WORDS = {
""" + "\n".join(lines) + "\n} satisfies Record<string, { of: 'head' | 'whole'; like: number[] }>;\nexport type Word = keyof typeof WORDS;\n")
