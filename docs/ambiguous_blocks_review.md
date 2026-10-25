# Ambiguous HDB block locations: read-only review

This is the initial OneMap-only review. The later
[HDB footprint verification](hdb_geocoding_correction.md) supports a unique
point for 23 blocks. Block 11297 still has two supported points. The project
database had all 24 blocks unresolved at the time of this initial review.

On 25 October 2026, a read-only query found 24 sold blocks with ambiguous
coordinates and 729 resale transactions. Each block's stored lookup address
had a cached OneMap response. The table combines those responses with the
recorded resale town and the property row's residential flag. All 24 property
rows are residential. Postal codes below are **OneMap candidate codes**, not
postal codes supplied by the HDB property or resale files. No stored location
or imported record was changed.

The geocoder expands street abbreviations and matches block number and street.
It then requires one unique latitude/longitude pair. Its additional postal
address check also requires one unique pair; it does not resolve any of these
24 cached lookups. A shared postal code does not imply identical points, and
rounding nearly equal points would be a new matching policy. A code with an
HDB-looking prefix is useful evidence, but does not alone verify a location.

**Classification:** *Site identified* means the recorded residential use and
town distinguish a named HDB estate from a conflicting candidate in the cache.
The exact point still needs verification before a geocoder change. *Point
ambiguous* means OneMap gives multiple points for the same postal address or
multiple facilities at one block. *Further evidence* means the current source
fields cannot safely distinguish distinct candidate sites. These are review
findings, not approved coordinate assignments.

| Block ID | Source address | Sales | OneMap candidate evidence | Classification |
|---:|---|---:|---|---|
| 22 | 359B ADMIRALTY DR | 33 | Both `752359`: plain address and Sun Bliss, different points. | Point ambiguous |
| 783 | 1 BEACH RD | 30 | `190001` Beach Road Gardens; `189673` and unposted Raffles Hotel, roughly another kilometre away. Recorded town: Kallang/Whampoa. | Site identified: Beach Road Gardens |
| 785 | 15 BEACH RD | 9 | `190015` Golden Beach Vista; `189677` Beach Centre; unposted Crawford Post Office. | Site identified: Golden Beach Vista |
| 788 | 3 BEACH RD | 29 | `190003` Beach Road Gardens versus `189674` Raffles Hotel. | Site identified: Beach Road Gardens |
| 840 | 518 BEDOK NTH AVE 2 | 19 | Both `460518`: plain address and Kaki Bukit Green, different points. | Point ambiguous |
| 1262 | 18 BEDOK STH RD | 63 | `460018` versus `469276`; both candidate buildings are unnamed, at distinct points. | Further evidence |
| 1265 | 20 BEDOK STH RD | 23 | `460020` versus `469277`; both unnamed and at distinct points. | Further evidence |
| 1302 | 46 BENDEMEER RD | 18 | `330046` plain residential address versus `339931` Bendemeer Industrial Estate. | Site identified: residential address |
| 1304 | 48 BENDEMEER RD | 18 | `330048` plain residential address versus `339932` Bendemeer Industrial Estate. | Site identified: residential address |
| 1615 | 186 BOON LAY AVE | 103 | Both `640186`: plain address and Boon Lay Vista, different points. | Point ambiguous |
| 2795 | 204 CHOA CHU KANG AVE 1 | 31 | `680204` plain address and an unposted public shelter nearby; `689471` Comfort Garden is farther away. | Site identified: `680204` area; exact point needs checking |
| 3609 | 716 CLEMENTI WEST ST 2 | 44 | Both `120716`: plain address and Vista 18, different points. | Point ambiguous |
| 4233 | 7 EVERTON PK | 21 | Both `080007`: plain address and Everton Park, different points. | Point ambiguous |
| 4723 | 408 HOUGANG AVE 10 | 27 | Both `530408`: plain address and Harmony View, different points. | Point ambiguous |
| 6598 | 6 KIM TIAN RD | 6 | `163006` plain residential address versus `169246` Kai Fook Mansion. | Site identified: residential address |
| 8597 | 2 QUEEN'S RD | 21 | `260002` Farrer Gardens versus unnamed `266733`, at distinct sites. The named estate is plausible, but the source has no postal code. | Further evidence |
| 8598 | 3 QUEEN'S RD | 44 | `260003` Farrer Gardens versus unnamed `266734`, at distinct sites. | Further evidence |
| 9711 | 2 ST. GEORGE'S RD | 35 | `322002` versus `328023`; both unnamed and at distinct points. `ST.` is correctly normalized to `SAINT`. | Further evidence |
| 11297 | 1 TG PAGAR PLAZA | 37 | `082001` at both a multistorey car park and Tanjong Pagar Plaza; an unposted preschool and post office have further points. | Point ambiguous: mixed facilities |
| 11421 | 102 TOWNER RD | 6 | `322102` plain address versus `327826` Townerville. The source confirms residential use but has no postal code. | Further evidence |
| 11423 | 104 TOWNER RD | 26 | `322104` plain address versus `327827` Townerville. | Further evidence |
| 11425 | 106 TOWNER RD | 17 | `322106` plain address and an unposted preschool differ by less than a millimetre in the cached coordinates; `327828` Townerville is a separate site. | Further evidence: site and precision |
| 11533 | 34 UPP CROSS ST | 50 | `050034` versus `058340`; both unnamed and at distinct points. | Further evidence |
| 11574 | 464 UPP SERANGOON RD | 19 | `530464` Harmony View @ Hougang versus unnamed `534794`, at distinct sites. Recorded town: Hougang. | Site identified: Harmony View |

The 24 rows total **729 sales**. The eight *site identified* rows show that
some ambiguities can be narrowed using existing source context. Seven rows
have multiple candidate points for one postal address. Nine rows require more
evidence to distinguish sites or define the block point. In particular,
`8597` and `8598` should not be resolved by selecting the unnamed candidate
whose address text happens to omit an estate name.

Before any future write-producing geocoding run, verify the block postal code
and intended building point against an authoritative HDB/address source, then
review a matching rule and tests in a separate approved change. Keep the
currently unresolved rows out of the map until that review is complete.
