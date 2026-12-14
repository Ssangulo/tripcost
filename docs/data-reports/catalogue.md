# Car catalogue: coverage report

Built by `scripts/build-catalogue.mjs build` from RDW open data retrieved 2026-12-14 (public domain; `m9d7-ebf2` passenger cars joined with `8ys7-d773` fuel rows). Generated: do not edit.

- Records (passenger cars in the register): 10,856,451
- Kept: 10,078,869 cars in 54,523 versions of 1,269 models from 107 makes
- Limits: first registered 1995 or later; ≥ 3 cars per version, ≥ 20 per model, ≥ 50 per make
- Hybrids without RDW's hybrid class (older cars), classed by their figures: 3 self-charging, 0 plug-in

## Left out

| Reason | Cars |
|---|---:|
| first registered before 1995 or no date | 403,151 |
| body: kampeerwagen | 168,207 |
| fuel: other | 125,213 |
| version under 3 cars | 48,493 |
| body: voor rolstoelen toegankelijk voertuig | 14,049 |
| model under 20 cars | 8,572 |
| no model name (type codes) | 4,301 |
| make under 50 cars | 1,769 |
| body: ambulance | 1,622 |
| body: lijkwagen | 1,114 |
| fuel: none | 859 |
| body: speciale groep | 179 |
| body: niet nader aangeduid | 30 |
| body: gesloten opbouw | 5 |
| body: Bestelwagen | 3 |
| body: containercarrier | 2 |
| body: vervoer van uitzond. Lading | 2 |
| body: taxi | 2 |
| body: bus | 2 |
| body: compressor | 1 |
| body: voor vervoer boten | 1 |
| body: bergingsvoertuig | 1 |
| body: voor vervoer voertuigen | 1 |
| body: resteelwagen | 1 |
| body: dieplader | 1 |
| body: takelwagen | 1 |

## Versions with the figures the model needs

Needed: petrol/diesel and hybrid = combined L/100 km; plug-in hybrid = weighted L/100 km, electric range and Wh/km; electric = Wh/km and range. Share of cars (share of versions) per first-registration band.

| Powertrain | 1995–2004 | 2005–2014 | 2015–2019 | 2020–2026 | All |
|---|---:|---:|---:|---:|---:|
| ice | 90.2 % (69.7 %) of 657,233 | 99.8 % (94.9 %) of 3,516,071 | 100.0 % (98.3 %) of 2,218,088 | 99.9 % (97.4 %) of 1,017,168 | 99.0 % (89.6 %) of 7,408,560 |
| hev | 100.0 % (100.0 %) of 621 | 100.0 % (97.1 %) of 84,494 | 100.0 % (97.8 %) of 146,848 | 100.0 % (99.2 %) of 768,205 | 100.0 % (98.9 %) of 1,000,168 |
| phev | 0.0 % (0.0 %) of 4 | 98.9 % (53.7 %) of 19,025 | 99.4 % (80.4 %) of 76,662 | 99.6 % (95.6 %) of 634,812 | 99.6 % (91.9 %) of 730,503 |
| bev | 0.0 % (0.0 %) of 4 | 92.4 % (70.4 %) of 5,091 | 99.0 % (88.7 %) of 84,756 | 99.8 % (96.4 %) of 849,787 | 99.7 % (95.0 %) of 939,638 |

## Test basis of the figures (cars in versions with a figure)

| Figure | NEDC | WLTP |
|---|---:|---:|
| L/100 km (petrol, diesel, hybrid) | 6,146,678 | 2,474,504 |
| weighted L/100 km (plug-in) | 80,086 | 649,863 |
| Wh/km (electric, plug-in) | 113,218 | 1,553,277 |
| electric range | 134,005 | 1,530,362 |

## Largest makes and their largest models

| Make | Cars | Models | Largest models (cars) |
|---|---:|---:|---|
| Volkswagen | 1,159,225 | 58 | Polo (288,959), Golf (269,728), up! (123,345), Tiguan (95,133), T-Roc (59,072), Passat (58,140), ID.3 (30,456), Touran (29,605) |
| Toyota | 776,343 | 46 | Yaris (205,954), Aygo (160,107), Corolla (59,802), Auris (56,982), C-HR (46,148), RAV4 (46,107), Yaris Cross (46,011), Aygo X (38,392) |
| Peugeot | 626,354 | 33 | 208 (113,523), 107 (101,161), 2008 (79,096), 308 (60,983), 108 (57,114), 3008 (48,433), 206 (41,246), 207 (38,043) |
| Renault | 624,400 | 30 | Clio (165,605), Captur (116,288), Twingo (105,087), Megane (68,245), Scenic (51,553), Kadjar (17,093), ZOE (15,277), Modus (12,847) |
| Opel | 608,404 | 30 | Corsa (180,283), Astra (117,060), Meriva (46,916), Agila (42,451), Mokka (42,241), Karl (31,777), Zafira (30,606), Crossland (29,368) |
| Ford | 592,751 | 35 | Fiesta (166,359), Focus (149,496), Kuga (60,153), Ka (53,720), C-MAX (33,703), Puma (32,329), Mondeo (18,407), Fusion (14,679) |
| Kia | 514,633 | 30 | Picanto (170,511), Niro (88,785), Ceed (60,260), Sportage (52,000), Rio (38,280), Stonic (24,237), Venga (18,345), EV3 (17,256) |
| BMW | 496,249 | 47 | 3 Series (115,196), 1 Series (69,941), 5 Series (60,917), X1 (37,709), 2 Series (29,497), X5 (27,260), X3 (25,834), iX1 (15,863) |
| Volvo | 427,561 | 29 | XC40 (70,508), XC60 (61,901), V60 (55,358), V70 (43,477), V40 (42,045), XC90 (32,032), EX30 (21,150), V50 (17,807) |
| Audi | 424,524 | 55 | A3 (94,924), A4 (52,771), A1 (46,228), A6 (35,257), Q5 (25,962), Q3 (22,250), Q4 (21,304), A5 (20,603) |
| Mercedes-Benz | 405,667 | 50 | C-Class (76,827), A-Class (72,312), B-Class (45,693), E-Class (40,150), CLA (32,021), GLC (26,431), GLA (18,406), GLE (9,935) |
| Hyundai | 362,969 | 33 | i10 (97,184), Kona (52,957), i20 (44,831), Tucson (43,007), i30 (21,176), ix20 (16,663), ix35 (13,346), Getz (12,589) |
| Citroën | 344,030 | 41 | C1 (113,205), C3 (82,716), C4 (18,929), C4 Picasso (18,883), C4 Cactus (17,573), C3 Aircross (14,938), Berlingo (12,411), C5 Aircross (11,434) |
| Škoda | 314,228 | 16 | Octavia (70,545), Fabia (62,083), Kodiaq (32,825), Enyaq (27,592), Citigo (19,963), Karoq (19,512), Elroq (18,411), Superb (18,180) |
| Suzuki | 290,734 | 20 | Swift (95,296), Alto (47,399), Vitara (30,189), Ignis (28,918), SX4 (25,246), Splash (14,600), Celerio (12,849), Wagon R (11,841) |

## Spot checks (the most registered version of each)

| Car | Version | Cars | Figure (basis) | Range | Mass, length |
|---|---|---:|---|---:|---|
| Volkswagen Passat 2006 diesel 77 kW | ice diesel 77 kW 1896 estate | 42 | 5.8 L/100 km (nedc) |  | 1452 kg, ? cm |
| Volkswagen Golf 2015 | ice petrol 77 kW 1197 estate | 2021 | 4.9 L/100 km (nedc) |  | 1135 kg, 426 cm |
| Toyota Prius 2010 | hev petrol 73 kW 1798 hatchback | 3487 | 4 L/100 km (nedc) |  | 1345 kg, 446 cm |
| Toyota Yaris 2020 | hev petrol 68 kW 1490 hatchback | 4586 | 4 L/100 km (wltp) |  | 1060 kg, 394 cm |
| Mitsubishi Outlander 2015 | phev petrol 89 kW 1998 estate | 5680 | 1.8 L weighted (nedc), 134 Wh/km | 52 km | 1820 kg, 470 cm |
| Volkswagen Golf 2021 | phev petrol 110 kW 1395 estate | 4165 | 1.1 L weighted (wltp), 146 Wh/km | 64 km | 1524 kg, 429 cm |
| Tesla Model 3 2023 | bev  208 kW  saloon | 2605 | 144 Wh/km (wltp) | 491 km | 1735 kg, 469 cm |
| Tesla Model 3 2024 | bev  208 kW  saloon | 7484 | 132 Wh/km (wltp) | 513 km | 1736 kg, 472 cm |
| Volkswagen ID.3 2021 | bev  150 kW  estate | 1498 | 155 Wh/km (wltp) | 423 km | 1705 kg, 426 cm |
| Nissan Leaf 2014 | bev  ? kW  mpv | 288 | 150 Wh/km (nedc) | 199 km | 1405 kg, 445 cm |

