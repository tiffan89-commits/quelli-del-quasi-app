CREATE TABLE fanta.seriea_team_form (
 season integer NOT NULL,
 team text NOT NULL,
 day date NOT NULL,
 score smallint NOT NULL CHECK (score BETWEEN 0 AND 100),
 revision text NOT NULL,
 data jsonb NOT NULL,
 PRIMARY KEY (season, team, day)
);
