import os
from flask import Flask, render_template, request, jsonify
import anthropic

app = Flask(__name__)
client = anthropic.Anthropic(api_key=os.environ.get("ANTHROPIC_API_KEY"))


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/generate", methods=["POST"])
def generate():
    data = request.get_json()
    topic = data.get("topic", "").strip()

    if not topic:
        return jsonify({"error": "বিষয় লিখুন"}), 400

    prompt = f"""তুমি একজন বাংলা YouTube কন্টেন্ট বিশেষজ্ঞ। নিচের বিষয়ের জন্য বাংলায় YouTube মেটাডেটা তৈরি করো।

বিষয়: {topic}

অনুগ্রহ করে নিচের ফরম্যাটে উত্তর দাও:

TITLE:
(একটি আকর্ষণীয় বাংলা টাইটেল, সর্বোচ্চ ৭০ অক্ষর)

DESCRIPTION:
(বাংলায় বিস্তারিত ডেসক্রিপশন, কমপক্ষে ৫০০ শব্দ। ভিডিওর বিষয়, কেন দেখবেন, কী শিখবেন তা উল্লেখ করো। ইমোজি ব্যবহার করতে পারো। শেষে সাবস্ক্রাইব ও লাইক করার অনুরোধ রাখো।)

TAGS:
(১০-১৫টি প্রাসঙ্গিক বাংলা ও ইংরেজি ট্যাগ, কমা দিয়ে আলাদা করো)"""

    message = client.messages.create(
        model="claude-opus-4-8",
        max_tokens=2048,
        thinking={"type": "adaptive"},
        messages=[{"role": "user", "content": prompt}],
    )

    response_text = ""
    for block in message.content:
        if block.type == "text":
            response_text = block.text
            break

    title, description, tags = parse_response(response_text)

    return jsonify({"title": title, "description": description, "tags": tags})


def parse_response(text):
    title = ""
    description = ""
    tags = ""

    lines = text.split("\n")
    current_section = None
    current_content = []

    for line in lines:
        stripped = line.strip()
        if stripped.startswith("TITLE:"):
            if current_section == "description":
                description = "\n".join(current_content).strip()
            elif current_section == "tags":
                tags = "\n".join(current_content).strip()
            current_section = "title"
            current_content = []
            remainder = stripped[6:].strip()
            if remainder:
                current_content.append(remainder)
        elif stripped.startswith("DESCRIPTION:"):
            if current_section == "title":
                title = "\n".join(current_content).strip()
            elif current_section == "tags":
                tags = "\n".join(current_content).strip()
            current_section = "description"
            current_content = []
            remainder = stripped[12:].strip()
            if remainder:
                current_content.append(remainder)
        elif stripped.startswith("TAGS:"):
            if current_section == "title":
                title = "\n".join(current_content).strip()
            elif current_section == "description":
                description = "\n".join(current_content).strip()
            current_section = "tags"
            current_content = []
            remainder = stripped[5:].strip()
            if remainder:
                current_content.append(remainder)
        else:
            if current_section:
                current_content.append(line)

    if current_section == "title":
        title = "\n".join(current_content).strip()
    elif current_section == "description":
        description = "\n".join(current_content).strip()
    elif current_section == "tags":
        tags = "\n".join(current_content).strip()

    return title, description, tags


if __name__ == "__main__":
    app.run(debug=True, port=5000)
