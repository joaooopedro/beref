# beREF

Diário de refeições em formato de caderno: uma folha por dia, horário na margem, refeição feita fica riscada.
App web que se instala na tela de início do iPhone. Sem conta e sem servidor: tudo fica guardado no aparelho.

## O que tem

- Dia montado pela hora de acordar e pelo horário do treino
- Seis refeições com medida caseira, trocas, preparo, foto e anotação
- Extras (doce, lanche fora do plano) somados ao dia
- Resumo do dia, semana, mês e estimativa de peso pela média das pesagens
- Sequência de dias e marcos
- Seis temas, modo claro e escuro, português, inglês e espanhol
- Abre sem internet depois da primeira visita

## Rodar

Não tem build. Qualquer servidor de arquivos serve:

```
python3 -m http.server 8765
```

## Arquivos

- `dados.js`: o plano (refeições, trocas, extras), temas e traduções
- `logica.js`: horários, sequência e ritmo de peso
- `app.js`: telas e ações
- `app.css`: estilo
- `sw.js`: uso sem internet

## Mudar a dieta

Editar `PLANO` em `dados.js`, subir `versao` e `data` e publicar. O app instalado pega a versão nova na segunda abertura com internet.
Frase nova precisa de tradução em `EN` e `ES` no mesmo arquivo; `node teste.mjs` avisa o que faltou.

## Teste

```
node teste.mjs
```
