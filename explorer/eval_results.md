# Search evaluation

303 recipes, 52 dishes. Run `dataset/.venv/bin/python -m explorer.evaluate`.

### Text search, Chinese descriptions

| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |
| --- | --- | --- | --- | --- | --- |
| Chinese-CLIP ViT-B/16 · text → recipe photos only | 50 | 0.820 | 0.592 | 0.895 | 0.738 |
| Chinese-CLIP ViT-B/16 · text → recipe texts only | 50 | 0.780 | 0.652 | 0.874 | 0.792 |
| Chinese-CLIP ViT-B/16 · text → photos + texts (50/50) | 50 | 0.920 | 0.704 | 0.955 | 0.864 |
| Chinese-CLIP ViT-B/16 · photos + texts + structured data (site) | 50 | **0.940** | **0.752** | **0.965** | **0.888** |
| OpenAI CLIP ViT-B/16 · text → recipe photos only | 50 | 0.020 | 0.048 | 0.102 | 0.057 |
| OpenAI CLIP ViT-B/16 · text → recipe texts only | 50 | 0.020 | 0.032 | 0.065 | 0.030 |
| OpenAI CLIP ViT-B/16 · text → photos + texts (50/50) | 50 | 0.040 | 0.044 | 0.103 | 0.058 |
| OpenAI CLIP ViT-B/16 · photos + texts + structured data (site) | 50 | 0.220 | 0.200 | 0.322 | 0.227 |
| **Auto (site default)** · photos + texts + structured data | 50 | **0.940** | **0.752** | **0.965** | **0.888** |

### Text search, English descriptions

| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |
| --- | --- | --- | --- | --- | --- |
| Chinese-CLIP ViT-B/16 · text → recipe photos only | 10 | 0.600 | 0.460 | 0.697 | 0.503 |
| Chinese-CLIP ViT-B/16 · text → recipe texts only | 10 | 0.300 | 0.360 | 0.481 | 0.429 |
| Chinese-CLIP ViT-B/16 · text → photos + texts (50/50) | 10 | 0.500 | 0.540 | 0.631 | 0.571 |
| Chinese-CLIP ViT-B/16 · photos + texts + structured data (site) | 10 | 0.600 | 0.600 | 0.713 | 0.639 |
| OpenAI CLIP ViT-B/16 · text → recipe photos only | 10 | 0.600 | 0.620 | 0.767 | 0.657 |
| OpenAI CLIP ViT-B/16 · text → recipe texts only | 10 | **0.900** | **0.900** | **0.925** | 0.868 |
| OpenAI CLIP ViT-B/16 · text → photos + texts (50/50) | 10 | **0.900** | 0.880 | **0.925** | 0.880 |
| OpenAI CLIP ViT-B/16 · photos + texts + structured data (site) | 10 | **0.900** | 0.880 | **0.925** | **0.888** |
| **Auto (site default)** · photos + texts + structured data | 10 | **0.900** | 0.880 | **0.925** | **0.888** |

### Photo search, leave-one-out (relevant = other recipes of the same dish)

| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |
| --- | --- | --- | --- | --- | --- |
| Chinese-CLIP ViT-B/16 · photo → recipe photos only | 301 | 0.774 | 0.569 | 0.835 | 0.671 |
| Chinese-CLIP ViT-B/16 · photo → recipe texts only | 301 | 0.658 | 0.569 | 0.737 | 0.692 |
| Chinese-CLIP ViT-B/16 · photo → photos + texts (80/20, site) | 301 | **0.817** | **0.621** | **0.864** | **0.724** |
| OpenAI CLIP ViT-B/16 · photo → recipe photos only | 301 | 0.674 | 0.470 | 0.764 | 0.568 |
| OpenAI CLIP ViT-B/16 · photo → recipe texts only | 301 | 0.548 | 0.460 | 0.628 | 0.563 |
| OpenAI CLIP ViT-B/16 · photo → photos + texts (80/20, site) | 301 | 0.688 | 0.522 | 0.778 | 0.615 |

### Photo → dish name (top-1 accuracy over 52 dishes, leave-one-out)

| Model | Zero-shot (dish names) | 10 nearest photos | Average (site) |
| --- | --- | --- | --- |
| Chinese-CLIP ViT-B/16 | 0.749 | 0.667 | 0.795 |
| OpenAI CLIP ViT-B/16 | 0.548 | 0.578 | 0.653 |

Dishes with a single recipe can never be found by the nearest-photo vote, which counts against it.
