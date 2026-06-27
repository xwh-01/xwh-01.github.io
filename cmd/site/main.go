package main

import (
	"fmt"
	"log"
	"os"

	"xwh-site/internal/generator"
	"xwh-site/internal/server"
)

func main() {
	log.SetFlags(0)

	if len(os.Args) < 2 {
		usage()
		os.Exit(1)
	}

	cfg := generator.Config{
		ContentDir:  "content",
		TemplateDir: "templates",
		StaticDir:   "static",
		OutputDir:   "public",
		SiteURL:     "",
	}

	switch os.Args[1] {
	case "generate":
		if err := generator.Generate(cfg); err != nil {
			log.Fatalf("generate failed: %v", err)
		}
		fmt.Println("generated public/")
	case "serve":
		if err := generator.Generate(cfg); err != nil {
			log.Fatalf("generate failed: %v", err)
		}
		if err := server.Serve(cfg.OutputDir, ":8080"); err != nil {
			log.Fatalf("serve failed: %v", err)
		}
	default:
		usage()
		os.Exit(1)
	}
}

func usage() {
	fmt.Println("usage:")
	fmt.Println("  go run ./cmd/site generate")
	fmt.Println("  go run ./cmd/site serve")
}
