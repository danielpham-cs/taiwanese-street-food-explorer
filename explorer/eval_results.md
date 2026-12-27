# Search evaluation

335 recipes, 58 dishes. Run `dataset/.venv/bin/python -m explorer.evaluate`.

### Text search, Chinese descriptions

| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |
| --- | --- | --- | --- | --- | --- |
| Keyword baseline · BM25 over title, ingredients and steps | 56 | 0.571 | 0.507 | 0.687 | 0.573 |
| Chinese-CLIP ViT-B/16 · text → recipe photos only | 56 | 0.821 | 0.604 | 0.897 | 0.743 |
| Chinese-CLIP ViT-B/16 · text → recipe texts only | 56 | 0.804 | 0.682 | 0.888 | 0.813 |
| Chinese-CLIP ViT-B/16 · text → photos + texts (50/50) | 56 | 0.929 | 0.729 | 0.960 | 0.875 |
| Chinese-CLIP ViT-B/16 · photos + texts + structured data (site) | 56 | **0.946** | **0.768** | 0.968 | **0.898** |
| OpenAI CLIP ViT-B/16 · text → recipe photos only | 56 | 0.036 | 0.036 | 0.110 | 0.057 |
| OpenAI CLIP ViT-B/16 · text → recipe texts only | 56 | 0.018 | 0.032 | 0.066 | 0.030 |
| OpenAI CLIP ViT-B/16 · text → photos + texts (50/50) | 56 | 0.036 | 0.036 | 0.098 | 0.046 |
| OpenAI CLIP ViT-B/16 · photos + texts + structured data (site) | 56 | 0.250 | 0.225 | 0.339 | 0.253 |
| **Auto (site default)** · photos + texts + structured data | 56 | **0.946** | **0.768** | 0.968 | **0.898** |
| Auto + 0.25 × BM25 | 56 | **0.946** | 0.746 | **0.970** | 0.886 |

### Text search, English descriptions

| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |
| --- | --- | --- | --- | --- | --- |
| Keyword baseline · BM25 over dish and ingredient names | 12 | 0.833 | 0.717 | 0.882 | 0.779 |
| Chinese-CLIP ViT-B/16 · text → recipe photos only | 12 | 0.500 | 0.417 | 0.657 | 0.485 |
| Chinese-CLIP ViT-B/16 · text → recipe texts only | 12 | 0.417 | 0.433 | 0.567 | 0.505 |
| Chinese-CLIP ViT-B/16 · text → photos + texts (50/50) | 12 | 0.583 | 0.583 | 0.692 | 0.630 |
| Chinese-CLIP ViT-B/16 · photos + texts + structured data (site) | 12 | 0.583 | 0.650 | 0.733 | 0.683 |
| OpenAI CLIP ViT-B/16 · text → recipe photos only | 12 | 0.667 | 0.650 | 0.806 | 0.699 |
| OpenAI CLIP ViT-B/16 · text → recipe texts only | 12 | 0.917 | 0.900 | 0.938 | 0.890 |
| OpenAI CLIP ViT-B/16 · text → photos + texts (50/50) | 12 | 0.917 | 0.883 | 0.938 | 0.895 |
| OpenAI CLIP ViT-B/16 · photos + texts + structured data (site) | 12 | **1.000** | 0.900 | **1.000** | **0.958** |
| **Auto (site default)** · photos + texts + structured data | 12 | **1.000** | 0.900 | **1.000** | **0.958** |
| Auto + 0.25 × BM25 | 12 | 0.917 | **0.917** | 0.958 | 0.925 |

### Taste and texture queries (酥脆的炸物, a sweet cold drink…)

| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |
| --- | --- | --- | --- | --- | --- |
| Auto · site without the taste tags | 12 | 0.750 | 0.683 | 0.808 | 0.640 |
| Auto · site (taste tags from dataset/taste.json) | 12 | **0.917** | **0.733** | **0.924** | **0.721** |

### Photo search, leave-one-out (relevant = other recipes of the same dish)

| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |
| --- | --- | --- | --- | --- | --- |
| Chinese-CLIP ViT-B/16 · photo → recipe photos only | 333 | 0.754 | 0.552 | 0.824 | 0.662 |
| Chinese-CLIP ViT-B/16 · photo → recipe texts only | 333 | 0.664 | 0.568 | 0.738 | 0.695 |
| Chinese-CLIP ViT-B/16 · photo → photos + texts (80/20, site) | 333 | **0.790** | **0.607** | **0.849** | **0.715** |
| OpenAI CLIP ViT-B/16 · photo → recipe photos only | 333 | 0.667 | 0.465 | 0.761 | 0.568 |
| OpenAI CLIP ViT-B/16 · photo → recipe texts only | 333 | 0.547 | 0.464 | 0.625 | 0.572 |
| OpenAI CLIP ViT-B/16 · photo → photos + texts (80/20, site) | 333 | 0.682 | 0.517 | 0.776 | 0.618 |

### Hybrid search, 54 Chinese descriptions, each with the photos of its dish

| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |
| --- | --- | --- | --- | --- | --- |
| text only | 336 | 0.950 | 0.699 | 0.965 | 0.892 |
| photo only | 336 | 0.780 | 0.562 | 0.841 | 0.726 |
| text + photo, 25% text | 336 | 0.932 | 0.693 | 0.951 | 0.882 |
| text + photo, 50% text (site) | 336 | 0.960 | 0.724 | 0.975 | 0.919 |
| text + photo, 75% text | 336 | **0.964** | **0.726** | **0.978** | **0.919** |

### Photo → dish name (top-1 accuracy over 58 dishes, leave-one-out)

| Model | Zero-shot (dish names) | 10 nearest photos | Average (site) |
| --- | --- | --- | --- |
| Chinese-CLIP ViT-B/16 | 0.740 | 0.654 | 0.779 |
| OpenAI CLIP ViT-B/16 | 0.543 | 0.567 | 0.636 |

Dishes with a single recipe can never be found by the nearest-photo vote, which counts against it.
