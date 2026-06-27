package generator

import (
	"fmt"
	"html/template"
	"io"
	"os"
	"path/filepath"

	"xwh-site/internal/content"
)

type Config struct {
	ContentDir  string
	TemplateDir string
	StaticDir   string
	OutputDir   string
	SiteURL     string
}

type SiteData struct {
	Title       string
	Description string
	Projects    []content.Project
	Notes       []content.Note
}

type DetailData struct {
	SiteData
	Project content.Project
	Note    content.Note
}

func Generate(cfg Config) error {
	projects, err := content.LoadProjects(filepath.Join(cfg.ContentDir, "projects"))
	if err != nil {
		return err
	}
	notes, err := content.LoadNotes(filepath.Join(cfg.ContentDir, "notes"))
	if err != nil {
		return err
	}

	if err := os.RemoveAll(cfg.OutputDir); err != nil {
		return fmt.Errorf("clean %s: %w", cfg.OutputDir, err)
	}
	if err := os.MkdirAll(cfg.OutputDir, 0755); err != nil {
		return fmt.Errorf("create %s: %w", cfg.OutputDir, err)
	}
	if err := copyDir(cfg.StaticDir, filepath.Join(cfg.OutputDir, "static")); err != nil {
		return err
	}

	site := SiteData{
		Title:       "New 的个人小站",
		Description: "项目、笔记、错题和一些生活碎碎念。",
		Projects:    projects,
		Notes:       notes,
	}

	pages := []struct {
		template string
		route    string
		data     any
	}{
		{"home.html", "/", site},
		{"projects.html", "/projects/", site},
		{"notes.html", "/notes/", site},
		{"about.html", "/about/", site},
	}
	for _, page := range pages {
		if err := renderPage(cfg, page.template, page.route, page.data); err != nil {
			return err
		}
	}

	for _, project := range projects {
		data := DetailData{SiteData: site, Project: project}
		if err := renderPage(cfg, "project.html", projectRoute(project.Slug), data); err != nil {
			return err
		}
	}
	for _, note := range notes {
		data := DetailData{SiteData: site, Note: note}
		if err := renderPage(cfg, "note.html", noteRoute(note.Slug), data); err != nil {
			return err
		}
	}

	return nil
}

func renderPage(cfg Config, pageTemplate, route string, data any) error {
	tmpl, err := template.ParseFiles(
		filepath.Join(cfg.TemplateDir, "layout.html"),
		filepath.Join(cfg.TemplateDir, pageTemplate),
	)
	if err != nil {
		return fmt.Errorf("parse template %s: %w", pageTemplate, err)
	}

	outPath := pagePath(cfg.OutputDir, route)
	if err := os.MkdirAll(filepath.Dir(outPath), 0755); err != nil {
		return fmt.Errorf("create page directory %s: %w", outPath, err)
	}

	file, err := os.Create(outPath)
	if err != nil {
		return fmt.Errorf("create page %s: %w", outPath, err)
	}
	defer file.Close()

	if err := tmpl.ExecuteTemplate(file, "layout", data); err != nil {
		return fmt.Errorf("render %s: %w", outPath, err)
	}
	return nil
}

func copyDir(src, dst string) error {
	entries, err := os.ReadDir(src)
	if err != nil {
		return fmt.Errorf("read static directory %s: %w", src, err)
	}
	if err := os.MkdirAll(dst, 0755); err != nil {
		return fmt.Errorf("create static directory %s: %w", dst, err)
	}

	for _, entry := range entries {
		srcPath := filepath.Join(src, entry.Name())
		dstPath := filepath.Join(dst, entry.Name())
		if entry.IsDir() {
			if err := copyDir(srcPath, dstPath); err != nil {
				return err
			}
			continue
		}
		if err := copyFile(srcPath, dstPath); err != nil {
			return err
		}
	}
	return nil
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return fmt.Errorf("open static file %s: %w", src, err)
	}
	defer in.Close()

	out, err := os.Create(dst)
	if err != nil {
		return fmt.Errorf("create static file %s: %w", dst, err)
	}
	defer out.Close()

	if _, err := io.Copy(out, in); err != nil {
		return fmt.Errorf("copy %s to %s: %w", src, dst, err)
	}
	return nil
}
