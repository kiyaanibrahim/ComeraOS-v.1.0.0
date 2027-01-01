export const announcementSection = `<div class="announce">{{ section.settings.text }}</div>
{% schema %}
{
  "name": "Announcement",
  "settings": [
    { "type": "text", "id": "text", "label": "Text", "default": "Free pickup on orders placed today." }
  ]
}
{% endschema %}
`

export const headerSection = `<header class="site-header">
  <a class="brand" href="{{ routes.root }}">{{ store.title }}</a>
  <nav>
    {% for item in menus.header %}
      <a href="{{ item.url }}">{{ item.label }}</a>
    {% endfor %}
  </nav>
  <a class="cart-link" href="{{ routes.cart }}">Cart ({{ cart.item_count }})</a>
</header>
{% schema %}
{
  "name": "Header",
  "settings": [
    { "type": "text", "id": "note", "label": "Note", "default": "" }
  ]
}
{% endschema %}
`

export const heroSection = `<section class="hero">
  <p class="eyebrow">{{ section.settings.eyebrow }}</p>
  <h1>{{ section.settings.heading }}</h1>
  <p>{{ section.settings.body }}</p>
  <a class="button" href="{{ routes.catalog }}">{{ section.settings.button }}</a>
</section>
{% schema %}
{
  "name": "Hero",
  "settings": [
    { "type": "text", "id": "eyebrow", "label": "Eyebrow", "default": "Now open" },
    { "type": "text", "id": "heading", "label": "Heading", "default": "Goods from this store" },
    { "type": "textarea", "id": "body", "label": "Body", "default": "Browse the catalog, add what you need, and place an order for pickup." },
    { "type": "text", "id": "button", "label": "Button", "default": "Shop the catalog" }
  ]
}
{% endschema %}
`

export const featuredSection = `<section class="featured">
  <div class="section-head">
    <h2>{{ section.settings.heading }}</h2>
    <a href="{{ routes.catalog }}">View all</a>
  </div>
  <div class="product-grid">
    {% for product in catalog.products limit: section.settings.count %}
      <a class="product-card" href="{{ product.url }}">
        {% if product.image != blank %}
          <img src="{{ product.image }}" alt="{{ product.title }}">
        {% else %}
          <div class="product-fallback">{{ product.title | slice: 0, 1 }}</div>
        {% endif %}
        <strong>{{ product.title }}</strong>
        <span>{{ product.price | money: store.currency }}</span>
      </a>
    {% endfor %}
  </div>
</section>
{% schema %}
{
  "name": "Featured products",
  "settings": [
    { "type": "text", "id": "heading", "label": "Heading", "default": "Featured" },
    { "type": "range", "id": "count", "label": "Products", "min": 2, "max": 12, "default": 4 }
  ]
}
{% endschema %}
`

export const productGridSection = `<section class="catalog">
  <h1>{{ section.settings.heading }}</h1>
  <div class="product-grid">
    {% for product in catalog.products %}
      <a class="product-card" href="{{ product.url }}">
        {% if product.image != blank %}
          <img src="{{ product.image }}" alt="{{ product.title }}">
        {% else %}
          <div class="product-fallback">{{ product.title | slice: 0, 1 }}</div>
        {% endif %}
        <strong>{{ product.title }}</strong>
        <span>{{ product.price | money: store.currency }}</span>
      </a>
    {% endfor %}
  </div>
</section>
{% schema %}
{
  "name": "Product grid",
  "settings": [
    { "type": "text", "id": "heading", "label": "Heading", "default": "Catalog" }
  ]
}
{% endschema %}
`

export const productMainSection = `<section class="product-main">
  {% if product %}
    <div class="product-media">
      {% if product.image != blank %}
        <img src="{{ product.image }}" alt="{{ product.title }}">
      {% else %}
        <div class="product-fallback">{{ product.title | slice: 0, 1 }}</div>
      {% endif %}
    </div>
    <div class="product-copy">
      <h1>{{ product.title }}</h1>
      <p class="price">{{ product.price | money: store.currency }}</p>
      <p>{{ product.description }}</p>
      {% if product.available %}
        {% form 'cart' %}
          <input type="hidden" name="product_id" value="{{ product.id }}">
          <label>Quantity <input type="number" name="quantity" value="1" min="1"></label>
          <button class="button" type="submit">{{ section.settings.button }}</button>
        {% endform %}
      {% else %}
        <p>Currently unavailable.</p>
      {% endif %}
    </div>
  {% else %}
    <p>This product is not in the catalog.</p>
  {% endif %}
</section>
{% schema %}
{
  "name": "Product",
  "settings": [
    { "type": "text", "id": "button", "label": "Button", "default": "Add to cart" }
  ]
}
{% endschema %}
`

export const richTextSection = `<section class="rich-text">
  <h2>{{ section.settings.heading }}</h2>
  <p>{{ section.settings.body }}</p>
</section>
{% schema %}
{
  "name": "Rich text",
  "settings": [
    { "type": "text", "id": "heading", "label": "Heading", "default": "Visit the store" },
    { "type": "textarea", "id": "body", "label": "Body", "default": "Orders placed here appear in Online sales for the team to fulfill." }
  ]
}
{% endschema %}
`

export const pageMainSection = `<article class="page-main">
  {% if page %}
    <h1>{{ page.title }}</h1>
    <div>{{ page.body }}</div>
  {% else %}
    <p>This page is not published.</p>
  {% endif %}
</article>
{% schema %}
{ "name": "Page", "settings": [] }
{% endschema %}
`

export const blogListSection = `<section class="blog-list">
  <h1>{{ blog.title | default: "Journal" }}</h1>
  {% for article in articles %}
    <a class="article-card" href="{{ article.url }}">
      <strong>{{ article.title }}</strong>
      <p>{{ article.excerpt }}</p>
    </a>
  {% else %}
    <p>No posts yet.</p>
  {% endfor %}
</section>
{% schema %}
{ "name": "Blog", "settings": [] }
{% endschema %}
`

export const articleMainSection = `<article class="article-main">
  {% if article %}
    <h1>{{ article.title }}</h1>
    <p>{{ article.body }}</p>
  {% else %}
    <p>This post is not published.</p>
  {% endif %}
</article>
{% schema %}
{ "name": "Article", "settings": [] }
{% endschema %}
`

export const cartMainSection = `<section class="cart-main">
  <h1>Cart</h1>
  {% if cart.item_count == 0 %}
    <p>Your cart is empty.</p>
    <a class="button" href="{{ routes.catalog }}">Continue shopping</a>
  {% else %}
    <ul class="cart-lines">
      {% for line in cart.lines %}
        <li>
          <span>{{ line.product.title }} × {{ line.quantity }}</span>
          <span>{{ line.line_price | money: store.currency }}</span>
        </li>
      {% endfor %}
    </ul>
    <p class="price">Total {{ cart.total | money: store.currency }}</p>
    <a class="button" href="{{ routes.checkout }}">Checkout</a>
  {% endif %}
</section>
{% schema %}
{ "name": "Cart", "settings": [] }
{% endschema %}
`

export const footerSection = `<footer class="site-footer">
  <strong>{{ store.title }}</strong>
  <nav>
    {% for item in menus.footer %}
      <a href="{{ item.url }}">{{ item.label }}</a>
    {% endfor %}
  </nav>
</footer>
{% schema %}
{ "name": "Footer", "settings": [] }
{% endschema %}
`

export const themeLayout = `{% section 'announcement' %}
{% section 'header' %}
<main>{{ content_for_layout | raw }}</main>
{% section 'footer' %}
`

export function themeTemplates() {
  return {
    "templates/index.json": {
      sections: {
        hero: { type: "hero", settings: {} },
        featured: { type: "featured-products", settings: { heading: "Featured", count: 4 } },
        story: { type: "rich-text", settings: {} },
      },
      order: ["hero", "featured", "story"],
    },
    "templates/catalog.json": {
      sections: { grid: { type: "product-grid", settings: { heading: "Catalog" } } },
      order: ["grid"],
    },
    "templates/collection.json": {
      sections: { grid: { type: "product-grid", settings: { heading: "Catalog" } } },
      order: ["grid"],
    },
    "templates/product.json": {
      sections: { main: { type: "product-main", settings: { button: "Add to cart" } } },
      order: ["main"],
    },
    "templates/page.json": {
      sections: { main: { type: "page-main", settings: {} } },
      order: ["main"],
    },
    "templates/blog.json": {
      sections: { main: { type: "blog-list", settings: {} } },
      order: ["main"],
    },
    "templates/article.json": {
      sections: { main: { type: "article-main", settings: {} } },
      order: ["main"],
    },
    "templates/cart.json": {
      sections: { main: { type: "cart-main", settings: {} } },
      order: ["main"],
    },
  }
}

export function themeSections() {
  return {
    "sections/announcement.constella": announcementSection,
    "sections/header.constella": headerSection,
    "sections/hero.constella": heroSection,
    "sections/featured-products.constella": featuredSection,
    "sections/product-grid.constella": productGridSection,
    "sections/product-main.constella": productMainSection,
    "sections/rich-text.constella": richTextSection,
    "sections/page-main.constella": pageMainSection,
    "sections/blog-list.constella": blogListSection,
    "sections/article-main.constella": articleMainSection,
    "sections/cart-main.constella": cartMainSection,
    "sections/footer.constella": footerSection,
  }
}
