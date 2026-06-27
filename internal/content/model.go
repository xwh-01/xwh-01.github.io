package content

import (
	"html/template"
	"time"
)

type Project struct {
	Title       string
	Slug        string
	Description string
	Repo        string
	Status      string
	Tech        []string
	Date        time.Time
	DateString  string
	HTML        template.HTML
}

type Note struct {
	Title      string
	Slug       string
	Date       time.Time
	DateString string
	Type       string
	Tags       []string
	Summary    string
	HTML       template.HTML
}
