package content

import (
	"bytes"
	"fmt"
	"html/template"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/extension"
	"github.com/yuin/goldmark/parser"
	"github.com/yuin/goldmark/renderer/html"
	"gopkg.in/yaml.v3"
)

type projectFrontMatter struct {
	Title       string   `yaml:"title"`
	Slug        string   `yaml:"slug"`
	Description string   `yaml:"description"`
	Repo        string   `yaml:"repo"`
	Status      string   `yaml:"status"`
	Tech        []string `yaml:"tech"`
	Date        string   `yaml:"date"`
	Cover       string   `yaml:"cover"`
}

type noteFrontMatter struct {
	Title   string   `yaml:"title"`
	Slug    string   `yaml:"slug"`
	Date    string   `yaml:"date"`
	Type    string   `yaml:"type"`
	Tags    []string `yaml:"tags"`
	Summary string   `yaml:"summary"`
	Image   string   `yaml:"image"`
}

var markdown = goldmark.New(
	goldmark.WithExtensions(extension.GFM),
	goldmark.WithParserOptions(parser.WithAutoHeadingID()),
	goldmark.WithRendererOptions(html.WithUnsafe()),
)

func LoadProjects(dir string) ([]Project, error) {
	files, err := markdownFiles(dir)
	if err != nil {
		return nil, err
	}

	projects := make([]Project, 0, len(files))
	for _, file := range files {
		item, err := parseProject(file)
		if err != nil {
			return nil, err
		}
		projects = append(projects, item)
	}

	sort.Slice(projects, func(i, j int) bool {
		return projects[i].Date.After(projects[j].Date)
	})
	return projects, nil
}

func LoadNotes(dir string) ([]Note, error) {
	files, err := markdownFiles(dir)
	if err != nil {
		return nil, err
	}

	notes := make([]Note, 0, len(files))
	for _, file := range files {
		item, err := parseNote(file)
		if err != nil {
			return nil, err
		}
		notes = append(notes, item)
	}

	sort.Slice(notes, func(i, j int) bool {
		return notes[i].Date.After(notes[j].Date)
	})
	return notes, nil
}

func markdownFiles(dir string) ([]string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", dir, err)
	}

	var files []string
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		name := entry.Name()
		if strings.EqualFold(filepath.Ext(name), ".md") {
			files = append(files, filepath.Join(dir, name))
		}
	}
	sort.Strings(files)
	return files, nil
}

func parseProject(path string) (Project, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return Project{}, fmt.Errorf("read project %s: %w", path, err)
	}

	fmRaw, body, err := splitFrontMatter(raw)
	if err != nil {
		return Project{}, fmt.Errorf("parse project %s: %w", path, err)
	}

	var fm projectFrontMatter
	if err := yaml.Unmarshal(fmRaw, &fm); err != nil {
		return Project{}, fmt.Errorf("parse project front matter %s: %w", path, err)
	}
	if err := requireProjectFields(path, fm); err != nil {
		return Project{}, err
	}

	date, err := parseDate(path, fm.Date)
	if err != nil {
		return Project{}, err
	}
	htmlBody, err := renderMarkdown(path, body)
	if err != nil {
		return Project{}, err
	}

	return Project{
		Title:       fm.Title,
		Slug:        fm.Slug,
		Description: fm.Description,
		Repo:        fm.Repo,
		Status:      fm.Status,
		Tech:        fm.Tech,
		Date:        date,
		DateString:  fm.Date,
		Cover:       fm.Cover,
		HTML:        template.HTML(htmlBody),
	}, nil
}

func parseNote(path string) (Note, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return Note{}, fmt.Errorf("read note %s: %w", path, err)
	}

	fmRaw, body, err := splitFrontMatter(raw)
	if err != nil {
		return Note{}, fmt.Errorf("parse note %s: %w", path, err)
	}

	var fm noteFrontMatter
	if err := yaml.Unmarshal(fmRaw, &fm); err != nil {
		return Note{}, fmt.Errorf("parse note front matter %s: %w", path, err)
	}
	if err := requireNoteFields(path, fm); err != nil {
		return Note{}, err
	}

	date, err := parseDate(path, fm.Date)
	if err != nil {
		return Note{}, err
	}
	htmlBody, err := renderMarkdown(path, body)
	if err != nil {
		return Note{}, err
	}

	return Note{
		Title:      fm.Title,
		Slug:       fm.Slug,
		Date:       date,
		DateString: fm.Date,
		Type:       fm.Type,
		Tags:       fm.Tags,
		Summary:    fm.Summary,
		Image:      fm.Image,
		HTML:       template.HTML(htmlBody),
	}, nil
}

func splitFrontMatter(raw []byte) ([]byte, []byte, error) {
	raw = bytes.TrimPrefix(raw, []byte{0xEF, 0xBB, 0xBF})
	raw = bytes.ReplaceAll(raw, []byte("\r\n"), []byte("\n"))
	if !bytes.HasPrefix(raw, []byte("---\n")) {
		return nil, nil, fmt.Errorf("missing front matter block starting with ---")
	}

	rest := raw[len("---\n"):]
	end := bytes.Index(rest, []byte("\n---\n"))
	if end < 0 {
		return nil, nil, fmt.Errorf("missing closing --- for front matter")
	}

	return rest[:end], rest[end+len("\n---\n"):], nil
}

func renderMarkdown(path string, body []byte) (string, error) {
	var out bytes.Buffer
	if err := markdown.Convert(body, &out); err != nil {
		return "", fmt.Errorf("render markdown %s: %w", path, err)
	}
	return out.String(), nil
}

func parseDate(path, value string) (time.Time, error) {
	date, err := time.Parse("2006-01-02", value)
	if err != nil {
		return time.Time{}, fmt.Errorf("%s has invalid date %q, want YYYY-MM-DD: %w", path, value, err)
	}
	return date, nil
}

func requireProjectFields(path string, fm projectFrontMatter) error {
	missing := requiredFields(map[string]bool{
		"title":       fm.Title != "",
		"slug":        fm.Slug != "",
		"description": fm.Description != "",
		"repo":        fm.Repo != "",
		"status":      fm.Status != "",
		"tech":        len(fm.Tech) > 0,
		"date":        fm.Date != "",
	})
	if len(missing) > 0 {
		return fmt.Errorf("project %s missing required front matter fields: %s", path, strings.Join(missing, ", "))
	}
	return nil
}

func requireNoteFields(path string, fm noteFrontMatter) error {
	missing := requiredFields(map[string]bool{
		"title":   fm.Title != "",
		"slug":    fm.Slug != "",
		"date":    fm.Date != "",
		"type":    fm.Type != "",
		"tags":    len(fm.Tags) > 0,
		"summary": fm.Summary != "",
	})
	if len(missing) > 0 {
		return fmt.Errorf("note %s missing required front matter fields: %s", path, strings.Join(missing, ", "))
	}
	return nil
}

func requiredFields(fields map[string]bool) []string {
	var missing []string
	for name, ok := range fields {
		if !ok {
			missing = append(missing, name)
		}
	}
	sort.Strings(missing)
	return missing
}
