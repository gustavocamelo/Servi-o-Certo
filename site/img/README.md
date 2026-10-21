# Fotos das categorias

O site procura estes arquivos nesta pasta. **Se o arquivo não existir, ele mostra um fundo colorido com o ícone** (nada quebra).

| Arquivo | Onde aparece |
|---|---|
| `hero.jpg` | Foto grande no topo da página inicial |
| `pedreiro.jpg`, `pintor.jpg`, `domestico.jpg`, `mecanico.jpg`, `eletricista.jpg`, `encanador.jpg`, `jardineiro.jpg`, `marido-aluguel.jpg` | Cartões da página inicial |
| `<id-da-categoria>.jpg` | Resultados de busca (os ids estão em `site/app.js`, campo `id:` de cada categoria) |

**Formato:** JPG, proporção 4:3, cerca de 800×600 px, até ~150 KB (comprima em squoosh.app).

**Onde achar fotos grátis:** Unsplash, Pexels, Pixabay. Confira a licença de cada foto (uso comercial, sem atribuição obrigatória) e prefira fotos de trabalhadores de verdade em ação. Buscas úteis: "pedreiro obra", "pintor parede", "eletricista", "encanador", "jardineiro", "diarista limpeza", "mecânico carro".

Não use fotos de pessoas reais como se fossem profissionais da plataforma sem autorização delas.

## Já incluídas
`hero.jpg`, `pedreiro.jpg`, `pintor.jpg`, `domestico.jpg`, `eletricista.jpg` (enviadas pelo dono do projeto).
**Atenção:** antes de abrir o site ao público, confirme que você tem licença de uso comercial dessas fotos (se vieram de iStock, Getty ou Google Imagens, normalmente não têm). Troque por fotos de Unsplash/Pexels/Pixabay ou compre a licença.

## Categorias sem foto
As categorias sem `img/<id>.jpg` mostram uma ilustração própria (arquivo `site/art.js`, em SVG, sem licença de terceiros). Ao adicionar uma foto com o nome da categoria, ela substitui o desenho automaticamente.
