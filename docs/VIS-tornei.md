# BeachRefs · Pool e tabellone

## Dati verificati sul servizio pubblico FIVB

Inviare un POST a https://www.fivb.org/Vis2009/XmlRequest.asmx con parametro form-urlencoded `Request` contenente XML. Per un evento con più competizioni, leggere i numeri dei BeachTournament dal Content di GetEvent. Interrogare separatamente ogni numero di torneo e mantenere separati maschile e femminile.

```xml
<Request Type="GetBeachMatchList" Fields="No NoInTournament NoRound RoundName RoundPhase Status NoTeamA NoTeamB TeamAName TeamBName TeamAType TeamBType MatchPointsA MatchPointsB WinnerRank LoserRank">
  <Filter NoTournament="8219" IncludeResults="True" />
</Request>
```

| Campione | Qualificazioni | Pool | Eliminazione e finali |
|---|---:|---:|---:|
| Mount Maunganui 8193 | 12 | 16 (A–D) | 12 dal Round of 12 |
| Yucatan 8219 | 24 | 32 (A–H) | 24 dal Round of 24 |

- `No` identifica la partita. `NoInTournament` riparte da 1 tra qualificazioni (RoundPhase 3) e fase principale (4). Per risolvere i riferimenti occorrono torneo, fase e numero locale.
- Nei campioni RoundName contiene Pool A, Quarterfinals, Semifinals, Final 3rd Place e Final 1st Place. Conservare le etichette sconosciute. Non dedurre il formato dal numero di squadre.
- A Yucatan TeamAType e TeamBType contengono XML codificato. La finale 56 riceve i Winner delle gare 53 e 54, la finale 55 i Loser delle stesse gare. Seed indica la testa di serie, Draw un sorteggio. Quando il nome manca si può indicare la provenienza senza pronosticare le squadre.
- Con Status 15 esistono anche bye senza avversario e con 0–0. Distinguere gli incontri chiusi da quelli effettivamente giocati. Non assegnare una vittoria basandosi solo sullo stato.
- GetBeachRoundList con filtro NoTournament ha restituito NotInNewFormat 1008. Non è stata verificata una classifica ufficiale delle pool. Entrambi i campioni hanno quattro incontri per pool, quindi non presumere un girone completo all'italiana. Mostrare risultati e avanzamento senza inventare spareggi o qualificazioni.
- I campioni sono storici. Riutilizzare la gestione live del calendario e verificare il comportamento con un torneo in corso. I conteggi si riferiscono alle partite pubblicate da VIS.
- GetBeachPoolList ha restituito BadParameter 1002 sul Type. Per Mount Maunganui la prima partita ha TeamBType pari a `<Bye />`.
