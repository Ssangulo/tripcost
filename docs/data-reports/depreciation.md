# Depreciation curves: build report

Written by `node scripts/build-depreciation.mjs build`; do not edit. Guides 2014–2025. Method: METHODS.md; limits: A-57, A-58.

## What was read

| Guide | Rows | Price cells used | Numbers in no column |
|---|---:|---:|---:|
| 2014 | 4454 | 14278 | 498 |
| 2015 | 4955 | 16106 | 490 |
| 2016 | 5482 | 18260 | 477 |
| 2017 | 5905 | 19861 | 473 |
| 2018 | 6163 | 21008 | 363 |
| 2019 | 6427 | 21713 | 164 |
| 2020 | 6651 | 22333 | 144 |
| 2021 | 6529 | 22167 | 28 |
| 2022 | 6451 | 22099 | 20 |
| 2023 | 6308 | 21952 | 0 |
| 2024 | 6155 | 22001 | 0 |
| 2025 | 5933 | 21530 | 0 |

Fuel group read from the guide's own words agrees with the matched register version for 94 % of the matched cells.

## Value lost per year of age (average over the guide pairs; 10th–90th percentile of the pairs)

| Age | petrol | diesel | hev | phev | bev |
|---:|---|---|---|---|---|
| 0 | 13 % (10 % to 15 %; 10 pairs, 2015 rows) | 15 % (12 % to 19 %; 10 pairs, 1460 rows) | 14 % (11 % to 17 %; 7 pairs, 337 rows) | 14 % (13 % to 15 %; 7 pairs, 353 rows) | 12 % (10 % to 14 %; 8 pairs, 795 rows) |
| 1 | 7 % (6 % to 9 %; 11 pairs, 5191 rows) | 8 % (5 % to 9 %; 11 pairs, 4014 rows) | 7 % (6 % to 10 %; 11 pairs, 639 rows) | 9 % (6 % to 11 %; 10 pairs, 550 rows) | 9 % (5 % to 12 %; 10 pairs, 858 rows) |
| 2 | 8 % (6 % to 10 %; 11 pairs, 6197 rows) | 9 % (6 % to 10 %; 11 pairs, 4943 rows) | 9 % (6 % to 13 %; 11 pairs, 691 rows) | 11 % (7 % to 13 %; 9 pairs, 560 rows) | 10 % (8 % to 13 %; 10 pairs, 726 rows) |
| 3 | 9 % (7 % to 11 %; 11 pairs, 6738 rows) | 9 % (6 % to 12 %; 11 pairs, 5601 rows) | 9 % (7 % to 14 %; 11 pairs, 643 rows) | 11 % (8 % to 14 %; 8 pairs, 474 rows) | 12 % (9 % to 14 %; 10 pairs, 552 rows) |
| 4 | 9 % (6 % to 12 %; 11 pairs, 7103 rows) | 10 % (6 % to 13 %; 11 pairs, 6131 rows) | 11 % (8 % to 15 %; 11 pairs, 533 rows) | 11 % (7 % to 15 %; 7 pairs, 356 rows) | 13 % (10 % to 17 %; 8 pairs, 401 rows) |
| 5 | 10 % (6 % to 13 %; 11 pairs, 7335 rows) | 11 % (6 % to 14 %; 11 pairs, 6519 rows) | 11 % (8 % to 15 %; 10 pairs, 390 rows) | 10 % (6 % to 15 %; 6 pairs, 262 rows) | 14 % (10 % to 18 %; 8 pairs, 292 rows) |
| 6 | 10 % (6 % to 14 %; 11 pairs, 7333 rows) | 11 % (6 % to 15 %; 11 pairs, 6730 rows) | 11 % (8 % to 15 %; 9 pairs, 277 rows) | 9 % (7 % to 12 %; 5 pairs, 171 rows) | 15 % (9 % to 21 %; 7 pairs, 212 rows) |
| 7 | 10 % (6 % to 15 %; 11 pairs, 7283 rows) | 11 % (6 % to 16 %; 11 pairs, 6758 rows) | 11 % (7 % to 16 %; 8 pairs, 221 rows) | – | 14 % (7 % to 20 %; 6 pairs, 144 rows) |
| 8 | 11 % (6 % to 15 %; 11 pairs, 7125 rows) | 12 % (7 % to 17 %; 11 pairs, 6590 rows) | 10 % (8 % to 14 %; 7 pairs, 189 rows) | – | 14 % (7 % to 20 %; 5 pairs, 110 rows) |
| 9 | 11 % (7 % to 15 %; 11 pairs, 7015 rows) | 12 % (7 % to 17 %; 11 pairs, 6341 rows) | 9 % (7 % to 12 %; 6 pairs, 166 rows) | – | – |
| 10 | 12 % (7 % to 15 %; 11 pairs, 6903 rows) | 12 % (7 % to 17 %; 11 pairs, 6034 rows) | 9 % (9 % to 10 %; 5 pairs, 142 rows) | – | – |
| 11 | 12 % (7 % to 16 %; 11 pairs, 6705 rows) | 13 % (8 % to 18 %; 11 pairs, 5519 rows) | – | – | – |
| 12 | 12 % (8 % to 17 %; 11 pairs, 6515 rows) | 13 % (9 % to 19 %; 11 pairs, 5026 rows) | – | – | – |
| 13 | 13 % (8 % to 18 %; 11 pairs, 6226 rows) | 14 % (9 % to 19 %; 11 pairs, 4506 rows) | – | – | – |
| 14 | 13 % (8 % to 18 %; 11 pairs, 5866 rows) | 14 % (9 % to 20 %; 11 pairs, 3954 rows) | – | – | – |
| 15 | 13 % (8 % to 19 %; 11 pairs, 5100 rows) | 14 % (8 % to 20 %; 11 pairs, 3167 rows) | – | – | – |
| 16 | 13 % (7 % to 19 %; 10 pairs, 3779 rows) | 14 % (8 % to 21 %; 10 pairs, 2227 rows) | – | – | – |
| 17 | 12 % (8 % to 19 %; 9 pairs, 2457 rows) | 13 % (8 % to 21 %; 9 pairs, 1378 rows) | – | – | – |
| 18 | 12 % (8 % to 17 %; 8 pairs, 1399 rows) | 12 % (8 % to 19 %; 8 pairs, 719 rows) | – | – | – |
| 19 | 9 % (4 % to 13 %; 7 pairs, 672 rows) | 10 % (7 % to 15 %; 6 pairs, 288 rows) | – | – | – |
| 20 | 10 % (8 % to 14 %; 6 pairs, 269 rows) | – | – | – | – |

Age 0 = from the new price to the first November guide. Each figure is measured up to age 20 (petrol), 19 (diesel), 10 (hev), 6 (phev), 8 (bev); above that, hybrids borrow petrol's and electric cars keep their last one.

## Norwegian value in kroner per euro of Dutch list price

| Age | petrol | diesel | hev | phev | bev |
|---:|---|---|---|---|---|
| 0 | 8.5 (38) | 9.14 (9) | 9.59 (43) | 10.84 (62) | 7.86 (269) |
| 1 | 8.05 (79) | 8.44 (17) | 8.36 (55) | 9.6 (83) | 6.9 (263) |
| 2 | 7.82 (110) | 7.84 (31) | 6.92 (84) | 7.84 (100) | 5.86 (195) |
| 3 | 7.31 (158) | 6.97 (60) | 6.82 (117) | 6.91 (117) | 5.01 (154) |
| 4 | 6.42 (262) | 6.1 (115) | 6.38 (133) | 6 (90) | 4.54 (115) |
| 5 | 5.78 (404) | 5.39 (236) | 5.77 (92) | 5.28 (83) | 3.68 (74) |
| 6 | 5.04 (498) | 4.8 (328) | 4.84 (40) | 4.23 (45) | 2.85 (45) |
| 7 | 4.38 (603) | 3.95 (445) | 4.24 (23) | 3.33 (32) | 2.49 (27) |
| 8 | 3.91 (588) | 3.45 (478) | 3.7 (15) | 2.86 (33) | 1.88 (30) |
| 9 | 3.5 (573) | 2.94 (491) | 3.21 (16) | 2.66 (23) | 1.51 (24) |
| 10 | 3.01 (592) | 2.58 (560) | 2.46 (23) | 2.16 (19) | 1.37 (16) |
| 11 | 2.66 (511) | 2.22 (466) | 2.3 (22) | 1.9 (10) | 1.21 (12) |
| 12 | 2.19 (493) | 1.86 (438) | 2.12 (21) | 1.67 (4) | 1.04 (10) |
| 13 | 1.89 (433) | 1.61 (432) | 1.98 (16) | 1.45 (3) | 0.89 (3) |
| 14 | 1.56 (410) | 1.34 (371) | 1.72 (9) | 1.26 (0) | 0.76 (3) |
| 15 | 1.32 (373) | 1.14 (291) | 1.49 (8) | 1.1 (0) | 0.65 (0) |

In brackets: cars matched. Ages with fewer than 12 follow the loss curve.

## How far a single car is from the estimate

| Group | List price: median error | List price: 80 % within | Typical value by mass band: median error |
|---|---:|---:|---:|
| petrol | 16 % | 36 % | 31 % |
| diesel | 17 % | 37 % | 25 % |
| hev | 12 % | 23 % | 33 % |
| phev | 13 % | 27 % | 23 % |
| bev | 11 % | 25 % | 21 % |
