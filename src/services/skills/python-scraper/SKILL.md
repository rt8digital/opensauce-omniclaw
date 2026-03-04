---
# Python Web Scraper Skill
# Enables AI agent to scrape websites and extract data using Python

name: python-scraper
version: 1.0.0
description: Web scraping and data extraction using Python with requests, BeautifulSoup, and other libraries
author: Omniclaw Team

tools:
  - name: scrapeWebsite
    description: Scrape a website and extract structured data using Python
    parameters:
      type: object
      properties:
        url:
          type: string
          description: URL of the website to scrape
        extractType:
          type: string
          description: Type of data to extract
          enum: [text, links, images, tables, numbers, custom]
        selector:
          type: string
          description: CSS selector for custom extraction (e.g., '.price', '#content', 'table')
        customCode:
          type: string
          description: Custom Python code for complex extraction (optional)
        headers:
          type: object
          description: Custom HTTP headers
        timeout:
          type: number
          description: Request timeout in seconds (default: 30)
      required:
        - url
        - extractType

  - name: scrapeMultiple
    description: Scrape multiple URLs and aggregate results
    parameters:
      type: object
      properties:
        urls:
          type: array
          items:
            type: string
          description: List of URLs to scrape
        extractType:
          type: string
          description: Type of data to extract from each page
          enum: [text, links, numbers, custom]
        selector:
          type: string
          description: CSS selector for extraction
        maxConcurrency:
          type: number
          description: Maximum concurrent requests (default: 5)
      required:
        - urls
        - extractType

  - name: extractNumbers
    description: Extract numerical data from a webpage (prices, metrics, statistics)
    parameters:
      type: object
      properties:
        url:
          type: string
          description: URL to extract numbers from
        numberPattern:
          type: string
          description: Pattern to match (e.g., 'price', 'rating', 'percentage')
        selector:
          type: string
          description: CSS selector to limit search scope
        format:
          type: string
          description: Number format expected
          enum: [integer, float, currency, percentage]
      required:
        - url

  - name: runPythonScraper
    description: Execute a custom Python scraping script with full control
    parameters:
      type: object
      properties:
        code:
          type: string
          description: Python code to execute for scraping
        saveResults:
          type: boolean
          description: Whether to save results to a file
        outputFormat:
          type: string
          description: Output format for saved results
          enum: [json, csv, txt]
      required:
        - code

triggers:
  - pattern: /scrape\s+(?:the\s+)?(?:website|site|page|url)/i
    description: User wants to scrape a website
  - pattern: /extract\s+(?:data|numbers|prices|info|information)/i
    description: User wants to extract data from a website
  - pattern: /python\s+(?:scrape|scraper|crawl)/i
    description: User wants to use Python for web scraping
  - keyword: "scrape website"
  - keyword: "web scraping"
  - keyword: "extract data"
  - keyword: "get numbers from"
  - intent: "web_scraping"
  - intent: "data_extraction"

constraints:
  sandbox: true
  requirePermission: true
  maxExecutionsPerMinute: 30
  allowedDomains:
    - "*"
  allowedFileExtensions:
    - .py
    - .json
    - .csv
    - .txt

dependencies:
  env:
    - PYTHON_PATH
  npm: []

tags:
  - scraping
  - web
  - data-extraction
  - python
  - automation

category: data-extraction
homepage: https://github.com/omniclaw/skills/python-scraper
license: MIT

metadata:
  capabilities:
    - web_scraping
    - data_extraction
    - html_parsing
    - api_calling
  python_packages:
    - requests
    - beautifulsoup4
    - lxml
    - pandas
    - selenium
    - scrapy
---

## Python Web Scraper Skill

This skill enables the AI agent to scrape websites and extract structured data using Python. It supports various extraction types including text, links, images, tables, and numerical data.

### Capabilities

- **Website Scraping**: Extract content from any public website
- **Data Extraction**: Pull specific data types (numbers, prices, ratings, etc.)
- **Custom Selectors**: Use CSS selectors for precise extraction
- **Batch Processing**: Scrape multiple URLs concurrently
- **Custom Scripts**: Execute full Python scripts for complex scenarios

### Usage Examples

#### Extract Text from a Website
```
User: "Scrape the text from https://example.com"
Agent: [Uses scrapeWebsite with extractType: text]
```

#### Extract Numbers/Prices
```
User: "Get all prices from https://shop.example.com/products"
Agent: [Uses extractNumbers with numberPattern: price]
```

#### Custom Extraction with CSS Selector
```
User: "Scrape all article titles from the news site"
Agent: [Uses scrapeWebsite with selector: 'h2.article-title']
```

#### Run Custom Python Script
```
User: "Scrape data using this Python code: [code]"
Agent: [Uses runPythonScraper with custom code]
```

### Python Libraries Available

When using `runPythonScraper`, the following packages are available:
- `requests` - HTTP library for fetching web pages
- `beautifulsoup4` - HTML/XML parsing
- `lxml` - Fast XML and HTML processing
- `pandas` - Data manipulation and analysis
- `json` - JSON data handling (built-in)
- `re` - Regular expressions (built-in)
- `urllib` - URL handling (built-in)

### Security Notes

- All scraping respects robots.txt (when checked)
- Rate limiting is applied to prevent overloading servers
- User permission is required before scraping
- Only public, non-authenticated data can be scraped
- Sensitive sites (banking, medical, etc.) are restricted

### Error Handling

Common errors and solutions:
- **403 Forbidden**: The site blocks scrapers. Try adding headers or use a different approach.
- **Timeout**: The site is slow. Increase the timeout parameter.
- **Parse Error**: The HTML structure changed. Update the selector.
- **SSL Error**: Certificate issues. The skill handles these automatically.
