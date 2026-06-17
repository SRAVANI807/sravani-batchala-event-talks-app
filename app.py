import os
import requests
import xml.etree.ElementTree as ET
from datetime import datetime
from flask import Flask, jsonify, render_template, request
from bs4 import BeautifulSoup

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache for simplicity
cache = {
    "data": None,
    "last_fetched": None
}

def parse_entry_content(html_content):
    if not html_content:
        return []
    soup = BeautifulSoup(html_content, 'html.parser')
    updates = []
    
    current_type = None
    current_elements = []
    
    for child in soup.children:
        # Check if it is a tag and name is h3
        if child.name == 'h3':
            if current_type is not None:
                updates.append({
                    'type': current_type,
                    'content': ''.join(str(e) for e in current_elements).strip()
                })
            current_type = child.get_text().strip()
            current_elements = []
        else:
            if current_type is not None:
                current_elements.append(child)
            elif child.name is not None or (isinstance(child, str) and child.strip()):
                # Elements before the first h3 (fallback, in case format changes)
                current_elements.append(child)
                
    if current_type is not None:
        updates.append({
            'type': current_type,
            'content': ''.join(str(e) for e in current_elements).strip()
        })
    elif current_elements:
        updates.append({
            'type': 'Update',
            'content': ''.join(str(e) for e in current_elements).strip()
        })
        
    return updates

def fetch_and_parse_feed():
    try:
        response = requests.get(FEED_URL, timeout=15)
        response.raise_for_status()
        xml_data = response.content
        
        # Atom feed namespace
        namespaces = {'atom': 'http://www.w3.org/2005/Atom'}
        
        root = ET.fromstring(xml_data)
        
        # Get global updated time
        feed_updated = root.find('atom:updated', namespaces)
        feed_updated_val = feed_updated.text if feed_updated is not None else ""
        
        entries = []
        for entry in root.findall('atom:entry', namespaces):
            title_el = entry.find('atom:title', namespaces)
            id_el = entry.find('atom:id', namespaces)
            updated_el = entry.find('atom:updated', namespaces)
            
            # Find alternate link
            link_el = entry.find("atom:link[@rel='alternate']", namespaces)
            if link_el is None:
                link_el = entry.find("atom:link", namespaces)
            link_href = link_el.attrib.get('href', '') if link_el is not None else ""
            
            content_el = entry.find('atom:content', namespaces)
            html_content = content_el.text if content_el is not None else ""
            
            title = title_el.text if title_el is not None else ""
            entry_id = id_el.text if id_el is not None else ""
            updated = updated_el.text if updated_el is not None else ""
            
            parsed_updates = parse_entry_content(html_content)
            
            entries.append({
                'id': entry_id,
                'date': title,
                'link': link_href,
                'updated': updated,
                'updates': parsed_updates
            })
            
        return {
            'status': 'success',
            'feed_updated': feed_updated_val,
            'entries': entries
        }
    except Exception as e:
        return {
            'status': 'error',
            'message': str(e)
        }

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    
    # Cache expiration logic (e.g. 5 minutes)
    now = datetime.now()
    should_fetch = (
        force_refresh or 
        cache["data"] is None or 
        cache["last_fetched"] is None or 
        (now - cache["last_fetched"]).total_seconds() > 300
    )
    
    if should_fetch:
        result = fetch_and_parse_feed()
        if result['status'] == 'success':
            cache["data"] = result
            cache["last_fetched"] = now
        else:
            # If fetch fails but we have cached data, return cached data with warning
            if cache["data"] is not None:
                response_data = cache["data"].copy()
                response_data["warning"] = f"Failed to fetch updates: {result['message']}. Showing cached data."
                return jsonify(response_data)
            return jsonify(result), 500
            
    # Add last fetched time to response
    response_data = cache["data"].copy()
    response_data["last_fetched"] = cache["last_fetched"].isoformat()
    return jsonify(response_data)

if __name__ == '__main__':
    app.run(debug=True, port=5000)
