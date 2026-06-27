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
	Cover       string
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
	Image      string
	HTML       template.HTML
}
