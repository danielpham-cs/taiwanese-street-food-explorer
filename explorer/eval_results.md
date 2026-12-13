# Search evaluation

303 recipes, 52 dishes. Run `dataset/.venv/bin/python -m explorer.evaluate`.

### Text search, Chinese descriptions

| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |
| --- | --- | --- | --- | --- | --- |
| Keyword baseline · BM25 over title, ingredients and steps | 50 | 0.520 | 0.456 | 0.651 | 0.522 |
| Chinese-CLIP ViT-B/16 · text → recipe photos only | 50 | 0.820 | 0.592 | 0.895 | 0.738 |
| Chinese-CLIP ViT-B/16 · text → recipe texts only | 50 | 0.780 | 0.652 | 0.874 | 0.792 |
| Chinese-CLIP ViT-B/16 · text → photos + texts (50/50) | 50 | 0.920 | 0.704 | 0.955 | 0.864 |
| Chinese-CLIP ViT-B/16 · photos + texts + structured data (site) | 50 | **0.940** | **0.748** | 0.965 | **0.887** |
| OpenAI CLIP ViT-B/16 · text → recipe photos only | 50 | 0.020 | 0.048 | 0.102 | 0.057 |
| OpenAI CLIP ViT-B/16 · text → recipe texts only | 50 | 0.020 | 0.032 | 0.065 | 0.030 |
| OpenAI CLIP ViT-B/16 · text → photos + texts (50/50) | 50 | 0.040 | 0.044 | 0.103 | 0.058 |
| OpenAI CLIP ViT-B/16 · photos + texts + structured data (site) | 50 | 0.220 | 0.204 | 0.322 | 0.227 |
| **Auto (site default)** · photos + texts + structured data | 50 | **0.940** | **0.748** | 0.965 | **0.887** |
| Auto + 0.25 × BM25 | 50 | **0.940** | 0.720 | **0.967** | 0.870 |

### Text search, English descriptions

| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |
| --- | --- | --- | --- | --- | --- |
| Keyword baseline · BM25 over dish and ingredient names | 10 | 0.800 | 0.700 | 0.858 | 0.737 |
| Chinese-CLIP ViT-B/16 · text → recipe photos only | 10 | 0.600 | 0.460 | 0.697 | 0.503 |
| Chinese-CLIP ViT-B/16 · text → recipe texts only | 10 | 0.300 | 0.360 | 0.481 | 0.429 |
| Chinese-CLIP ViT-B/16 · text → photos + texts (50/50) | 10 | 0.500 | 0.540 | 0.631 | 0.571 |
| Chinese-CLIP ViT-B/16 · photos + texts + structured data (site) | 10 | 0.600 | 0.600 | 0.712 | 0.638 |
| OpenAI CLIP ViT-B/16 · text → recipe photos only | 10 | 0.600 | 0.620 | 0.767 | 0.657 |
| OpenAI CLIP ViT-B/16 · text → recipe texts only | 10 | **0.900** | **0.900** | **0.925** | 0.868 |
| OpenAI CLIP ViT-B/16 · text → photos + texts (50/50) | 10 | **0.900** | 0.880 | **0.925** | 0.880 |
| OpenAI CLIP ViT-B/16 · photos + texts + structured data (site) | 10 | **0.900** | 0.880 | **0.925** | 0.890 |
| **Auto (site default)** · photos + texts + structured data | 10 | **0.900** | 0.880 | **0.925** | 0.890 |
| Auto + 0.25 × BM25 | 10 | **0.900** | **0.900** | **0.925** | **0.901** |

### Photo search, leave-one-out (relevant = other recipes of the same dish)

| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |
| --- | --- | --- | --- | --- | --- |
| Chinese-CLIP ViT-B/16 · photo → recipe photos only | 301 | 0.774 | 0.569 | 0.835 | 0.671 |
| Chinese-CLIP ViT-B/16 · photo → recipe texts only | 301 | 0.658 | 0.569 | 0.737 | 0.692 |
| Chinese-CLIP ViT-B/16 · photo → photos + texts (80/20, site) | 301 | **0.817** | **0.621** | **0.864** | **0.724** |
| OpenAI CLIP ViT-B/16 · photo → recipe photos only | 301 | 0.674 | 0.470 | 0.764 | 0.568 |
| OpenAI CLIP ViT-B/16 · photo → recipe texts only | 301 | 0.548 | 0.460 | 0.628 | 0.563 |
| OpenAI CLIP ViT-B/16 · photo → photos + texts (80/20, site) | 301 | 0.688 | 0.522 | 0.778 | 0.615 |

### Hybrid search, 48 Chinese descriptions, each with the photos of its dish

| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |
| --- | --- | --- | --- | --- | --- |
| text only | 304 | 0.944 | 0.694 | 0.961 | 0.884 |
| photo only | 304 | 0.805 | 0.573 | 0.855 | 0.734 |
| text + photo, 25% text | 304 | 0.924 | 0.689 | 0.946 | 0.876 |
| text + photo, 50% text (site) | 304 | 0.955 | 0.716 | 0.972 | **0.912** |
| text + photo, 75% text | 304 | **0.959** | **0.717** | **0.975** | 0.912 |

### Photo → dish name (top-1 accuracy over 52 dishes, leave-one-out)

| Model | Zero-shot (dish names) | 10 nearest photos | Average (site) |
| --- | --- | --- | --- |
| Chinese-CLIP ViT-B/16 | 0.749 | 0.667 | 0.795 |
| OpenAI CLIP ViT-B/16 | 0.548 | 0.578 | 0.653 |

Dishes with a single recipe can never be found by the nearest-photo vote, which counts against it.
