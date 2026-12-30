# Search evaluation

447 recipes, 74 dishes. Run `dataset/.venv/bin/python -m explorer.evaluate`.

### Text search, Chinese descriptions

| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |
| --- | --- | --- | --- | --- | --- |
| Keyword baseline · BM25 over title, ingredients and steps | 73 | 0.603 | 0.447 | 0.703 | 0.527 |
| Chinese-CLIP ViT-B/16 · text → recipe photos only | 73 | 0.726 | 0.581 | 0.823 | 0.696 |
| Chinese-CLIP ViT-B/16 · text → recipe texts only | 73 | 0.726 | 0.658 | 0.846 | 0.763 |
| Chinese-CLIP ViT-B/16 · text → photos + texts (50/50) | 73 | 0.904 | 0.718 | 0.941 | 0.835 |
| Chinese-CLIP ViT-B/16 · photos + texts + structured data (site) | 73 | **0.945** | **0.751** | **0.963** | **0.867** |
| OpenAI CLIP ViT-B/16 · text → recipe photos only | 73 | 0.027 | 0.019 | 0.084 | 0.038 |
| OpenAI CLIP ViT-B/16 · text → recipe texts only | 73 | 0.027 | 0.019 | 0.060 | 0.031 |
| OpenAI CLIP ViT-B/16 · text → photos + texts (50/50) | 73 | 0.041 | 0.027 | 0.094 | 0.038 |
| OpenAI CLIP ViT-B/16 · photos + texts + structured data (site) | 73 | 0.233 | 0.178 | 0.312 | 0.215 |
| **Auto (site default)** · photos + texts + structured data | 73 | **0.945** | **0.751** | **0.963** | **0.867** |
| Auto + 0.25 × BM25 | 73 | 0.932 | 0.729 | 0.958 | 0.840 |

### Text search, English descriptions

| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |
| --- | --- | --- | --- | --- | --- |
| Keyword baseline · BM25 over dish and ingredient names | 18 | 0.889 | 0.744 | 0.922 | 0.799 |
| Chinese-CLIP ViT-B/16 · text → recipe photos only | 18 | 0.389 | 0.356 | 0.565 | 0.432 |
| Chinese-CLIP ViT-B/16 · text → recipe texts only | 18 | 0.389 | 0.444 | 0.527 | 0.471 |
| Chinese-CLIP ViT-B/16 · text → photos + texts (50/50) | 18 | 0.556 | 0.544 | 0.658 | 0.597 |
| Chinese-CLIP ViT-B/16 · photos + texts + structured data (site) | 18 | 0.611 | 0.611 | 0.733 | 0.654 |
| OpenAI CLIP ViT-B/16 · text → recipe photos only | 18 | 0.667 | 0.533 | 0.769 | 0.610 |
| OpenAI CLIP ViT-B/16 · text → recipe texts only | 18 | 0.889 | 0.844 | 0.921 | 0.852 |
| OpenAI CLIP ViT-B/16 · text → photos + texts (50/50) | 18 | 0.833 | 0.833 | 0.889 | 0.863 |
| OpenAI CLIP ViT-B/16 · photos + texts + structured data (site) | 18 | 0.889 | 0.856 | 0.931 | 0.903 |
| **Auto (site default)** · photos + texts + structured data | 18 | 0.889 | 0.856 | 0.931 | 0.903 |
| Auto + 0.25 × BM25 | 18 | **0.944** | **0.900** | **0.972** | **0.924** |

### Taste and texture queries (酥脆的炸物, a sweet cold drink…)

| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |
| --- | --- | --- | --- | --- | --- |
| Auto · site without the taste tags | 12 | 0.833 | 0.700 | 0.868 | 0.665 |
| Auto · site (taste tags from dataset/taste.json) | 12 | **0.917** | **0.767** | **0.923** | **0.763** |

### Photo search, leave-one-out (relevant = other recipes of the same dish)

| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |
| --- | --- | --- | --- | --- | --- |
| Chinese-CLIP ViT-B/16 · photo → recipe photos only | 445 | 0.712 | 0.528 | 0.796 | 0.620 |
| Chinese-CLIP ViT-B/16 · photo → recipe texts only | 445 | 0.618 | 0.543 | 0.704 | 0.649 |
| Chinese-CLIP ViT-B/16 · photo → photos + texts (80/20, site) | 445 | **0.755** | **0.581** | **0.826** | **0.676** |
| OpenAI CLIP ViT-B/16 · photo → recipe photos only | 445 | 0.625 | 0.433 | 0.725 | 0.521 |
| OpenAI CLIP ViT-B/16 · photo → recipe texts only | 445 | 0.470 | 0.407 | 0.560 | 0.502 |
| OpenAI CLIP ViT-B/16 · photo → photos + texts (80/20, site) | 445 | 0.638 | 0.478 | 0.738 | 0.565 |

### Hybrid search, 71 Chinese descriptions, each with the photos of its dish

| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |
| --- | --- | --- | --- | --- | --- |
| text only | 484 | 0.941 | 0.682 | 0.956 | 0.863 |
| photo only | 484 | 0.739 | 0.550 | 0.816 | 0.691 |
| text + photo, 25% text | 484 | 0.913 | 0.683 | 0.941 | 0.851 |
| text + photo, 50% text (site) | 484 | 0.942 | 0.717 | 0.962 | 0.888 |
| text + photo, 75% text | 484 | **0.950** | **0.719** | **0.964** | **0.891** |

### Photo → dish name (top-1 accuracy over 74 dishes, leave-one-out)

| Model | Zero-shot (dish names) | 10 nearest photos | Average (site) |
| --- | --- | --- | --- |
| Chinese-CLIP ViT-B/16 | 0.680 | 0.660 | 0.729 |
| OpenAI CLIP ViT-B/16 | 0.447 | 0.553 | 0.579 |

Dishes with a single recipe can never be found by the nearest-photo vote, which counts against it.
